import type { Query, QueryClient } from "@tanstack/react-query";

import { hashKey, useQueryClient } from "@tanstack/react-query";
import { createCoalescer } from "@vitnode/core/lib/coalesce";
import { useVitNodeWebSocket } from "@vitnode/core/ws/use-websocket";
import React from "react";

import type {
  ChatsServerMessage,
  IncomingMessageSignal,
} from "@/contract/live";

import { chatsChannel } from "@/contract/live";

import type { ThreadData } from "./queries";

import { bindAcks } from "./acks";
import { type getGlobalChat, isGone } from "./api";
import { writeDraft } from "./drafts";
import { noteGlobalRefused, rejoinGlobalRoom } from "./global-room";
import {
  clearRevoked,
  clearTyping,
  noteReceipt,
  noteRevoked,
  noteTyping,
  revokedIds,
  setLiveConnection,
} from "./live-store";
import {
  chatsKeys,
  conversationQueryOptions,
  globalChatQueryOptions,
  refreshInbox,
} from "./queries";
import { syncThread } from "./thread-cache";

const DEBOUNCE_MS = 250;
const MAX_WAIT_MS = 1500;
/** How often a visible tab asks for news while the site has no open socket. */
const POLL_MS = 20_000;

/** A new message someone else sent, as the server announced it. */
export interface IncomingMessage extends IncomingMessageSignal {
  conversationId: number;
  eventId: string;
}

const quietly = (request: Promise<unknown>): void => {
  // A refresh that fails leaves what is on screen; the next event, focus or
  // reconnect tries again.
  request.catch(() => undefined);
};

interface LiveCache {
  account: () => void;
  conversation: (id: number) => void;
  destroy: () => void;
  /** The global chat's room is open here, which it was not until now. */
  joinedGlobal: () => void;
  messages: (id: number, mutation: number, isReload: boolean) => void;
  /** `hasMissedEvents`: the socket was gone for a while and is back. */
  reconcile: (hasMissedEvents: boolean) => void;
  /** The member read something in another tab or on another device. */
  readElsewhere: () => void;
  revoke: (id: number) => void;
  setConnected: (isConnected: boolean) => void;
  settings: () => void;
}

/**
 * Keeps the query cache in step with the server. The socket only ever says that
 * something changed; everything shown is read over HTTP.
 */
const createLiveCache = (
  queryClient: QueryClient,
  viewerId: number,
): LiveCache => {
  /** Conversations with loaded history that missed changes while hidden. */
  const behind = new Set<number>();
  /** The newest change counter heard of, by conversation. */
  const mutations = new Map<number, number>();
  const staleLists = new Set<number>();
  const globalHash = hashKey(chatsKeys.global(viewerId));
  let isConnected = false;
  let hasJoinedGlobal = false;

  const invalidate = async (queryKey: readonly unknown[]): Promise<void> =>
    await queryClient.invalidateQueries({ queryKey });

  /** Reads again what is shown of a conversation's messages outside its history. */
  const refreshDerived = async (id: number): Promise<void> => {
    await Promise.all([
      ...["pins", "search", "shared"].map(
        async part =>
          await invalidate([...chatsKeys.everythingOf(viewerId, id), part]),
      ),
      // Only one on screen: it may rest on a message that changed or went.
      queryClient.invalidateQueries({
        predicate: query =>
          !!(query.state.data as undefined | { summary: unknown })?.summary,
        queryKey: chatsKeys.summaries(viewerId, id),
      }),
    ]);
  };

  const inbox = createCoalescer({
    debounceMs: DEBOUNCE_MS,
    maxWaitMs: MAX_WAIT_MS,
    run: async () => await refreshInbox(queryClient, viewerId),
  });
  const lists = createCoalescer({
    debounceMs: DEBOUNCE_MS,
    maxWaitMs: MAX_WAIT_MS,
    run: async () => {
      const ids = [...staleLists];
      staleLists.clear();
      await Promise.all([
        ...ids.map(refreshDerived),
        ...ids
          .flatMap(id => [
            chatsKeys.conversation(viewerId, id),
            chatsKeys.scheduled(viewerId, id),
          ])
          .map(invalidate),
      ]);
    },
  });

  const threadIdOf = ({ queryKey }: Pick<Query, "queryKey">): null | number => {
    const [plugin, viewer, scope, id, part] = queryKey;

    return plugin === chatsKeys.all[0] &&
      viewer === viewerId &&
      scope === "conversation" &&
      part === "thread" &&
      typeof id === "number"
      ? id
      : null;
  };

  /** Reads these parts of every conversation again. */
  const refreshParts = async (...parts: string[]): Promise<void> => {
    await queryClient.invalidateQueries({
      predicate: ({ queryKey: [plugin, viewer, scope, , part] }) =>
        plugin === chatsKeys.all[0] &&
        viewer === viewerId &&
        (scope === "conversation"
          ? parts.includes(`${part}`)
          : scope === "global" && parts.includes("details")),
    });
  };

  const revoke = (id: number): void => {
    noteRevoked(id);
    writeDraft({ conversationId: id }, null);
    behind.delete(id);
    mutations.delete(id);
    inbox.schedule();
    // After the surfaces showing it have let go: removing a query someone still
    // reads would leave its last data on their screen.
    setTimeout(() => {
      queryClient.removeQueries({
        queryKey: chatsKeys.everythingOf(viewerId, id),
      });
    }, 0);
  };

  const sync = (id: number): void => {
    const threads = queryClient
      .getQueryCache()
      .findAll({ queryKey: chatsKeys.threads(viewerId, id) });
    if (!threads.some(query => query.getObserversCount() > 0)) {
      if (threads.length > 0) behind.add(id);

      return;
    }
    behind.delete(id);
    quietly(
      syncThread(queryClient, viewerId, id).catch((error: unknown) => {
        if (isGone(error)) revoke(id);
        else behind.add(id);
      }),
    );
  };

  /**
   * Reads the loaded pages again. What the viewer may see changed without the
   * messages changing, as after an unblock, so asking for changes finds nothing.
   */
  const reload = (id: number): void => {
    const queryKey = chatsKeys.threads(viewerId, id);
    queryClient.removeQueries({ queryKey, type: "inactive" });
    quietly(invalidate(queryKey));
  };

  // A thread that was not on screen while things changed catches up as soon as
  // it is shown, and so does one whose page was read before a change that
  // arrived first.
  const unsubscribe = queryClient.getQueryCache().subscribe(event => {
    if (
      event.type === "updated" &&
      event.action.type === "success" &&
      event.query.queryHash === globalHash
    ) {
      // The site turned it on again: the server only hands it to who may read it.
      const { conversation } = event.query.state.data as Awaited<
        ReturnType<typeof getGlobalChat>
      >;
      if (conversation) {
        clearRevoked(conversation.id);
        rejoinGlobalRoom();
      }
    }
    const id = threadIdOf(event.query);
    if (id === null) return;
    if (event.type === "observerAdded" && event.query.state.data) {
      if (behind.has(id) || !isConnected) sync(id);
    }
    if (
      event.type === "updated" &&
      event.action.type === "success" &&
      !event.action.manual
    ) {
      const pages = (event.query.state.data as ThreadData | undefined)?.pages;
      const seen = Math.min(...(pages ?? []).map(page => page.mutation));
      if (behind.has(id) || seen < (mutations.get(id) ?? 0)) sync(id);
    }
  });

  /** Access that went with a role or a restriction may be back. */
  const recheckRevoked = (): void => {
    for (const id of revokedIds()) {
      queryClient
        .query({ ...conversationQueryOptions(viewerId, id), staleTime: 0 })
        .then(
          () => {
            clearRevoked(id);
          },
          () => undefined, // Still gone: the surface keeps saying so.
        );
    }
  };

  const account = (): void => {
    inbox.schedule();
    recheckRevoked();
    quietly(
      Promise.all([
        invalidate(chatsKeys.profile(viewerId)),
        invalidate(chatsKeys.contactStates(viewerId)),
        invalidate(chatsKeys.contacts(viewerId)),
        refreshParts("details"),
      ]),
    );
  };

  const loadedIds = (): number[] => [
    ...new Set(
      queryClient
        .getQueryCache()
        .getAll()
        .flatMap(query => threadIdOf(query) ?? []),
    ),
  ];
  const readElsewhere = (): void => {
    inbox.schedule();
    for (const id of loadedIds()) sync(id);
    quietly(refreshParts("details"));
  };

  return {
    account,
    conversation: id => {
      inbox.schedule();
      quietly(
        Promise.all(
          [
            chatsKeys.conversation(viewerId, id),
            chatsKeys.members(viewerId, id),
            chatsKeys.invites(viewerId, id),
            chatsKeys.scheduled(viewerId, id),
            chatsKeys.summaries(viewerId, id),
            chatsKeys.contactStates(viewerId),
          ].map(invalidate),
        ),
      );
    },
    destroy: () => {
      inbox.cancel();
      lists.cancel();
      unsubscribe();
    },
    // Nobody told this browser what changed while its panel was closed.
    joinedGlobal: () => {
      const id = queryClient.getQueryData(
        globalChatQueryOptions(viewerId).queryKey,
      )?.conversation?.id;
      const isAgain = hasJoinedGlobal;
      hasJoinedGlobal = true;
      if (id === undefined) return;
      sync(id);
      // Its first page may have been read just before the room opened.
      const isLoading = queryClient
        .getQueryCache()
        .findAll({ queryKey: chatsKeys.threads(viewerId, id) })
        .some(query => query.state.data === undefined);
      if (isLoading) behind.add(id);
      if (!isAgain) return;
      reload(id);
      staleLists.add(id);
      lists.schedule();
    },
    messages: (id, mutation, isReload) => {
      mutations.set(id, Math.max(mutation, mutations.get(id) ?? 0));
      inbox.schedule();
      staleLists.add(id);
      lists.schedule();
      sync(id);
      if (isReload) reload(id);
    },
    // Reads again whatever may have changed unheard: the server replays nothing.
    reconcile: hasMissedEvents => {
      readElsewhere();
      if (hasMissedEvents) loadedIds().forEach(reload);
      recheckRevoked();
      quietly(
        Promise.all([
          refreshParts("invites", "members", "scheduled"),
          ...loadedIds().map(refreshDerived),
        ]),
      );
    },
    readElsewhere,
    revoke,
    setConnected: next => {
      isConnected = next;
    },
    settings: () => {
      account();
      quietly(invalidate(chatsKeys.globalParticipants(viewerId)));
    },
  };
};

/**
 * The one live controller of the browser tab: follows the chats channel on the
 * site's shared socket, reads what changed over HTTP and hands new messages to
 * `onIncoming`. Mounted once, by the layout overlay. Without a socket it reads
 * again when the member comes back to the tab, and now and then while they stay.
 */
export const useChatsLive = ({
  onIncoming,
  viewerId,
}: {
  onIncoming: (message: IncomingMessage) => void;
  viewerId: number;
}): void => {
  const queryClient = useQueryClient();
  const cacheRef = React.useRef<LiveCache | null>(null);
  const hasConnectedRef = React.useRef(false);

  const onMessage = (message: ChatsServerMessage): void => {
    const cache = cacheRef.current;
    if (!cache) return;
    switch (message.type) {
      case "account":
        cache.account();
        break;
      case "conversation":
        clearRevoked(message.conversationId);
        cache.conversation(message.conversationId);
        break;
      case "global.joined":
        cache.joinedGlobal();
        break;
      case "global.refused":
        noteGlobalRefused();
        cache.settings();
        break;
      case "settings":
        cache.settings();
        break;
      case "messages": {
        const { conversationId, eventId, incoming, mutation, reload } = message;
        cache.messages(conversationId, mutation, reload === true);
        if (!incoming || incoming.actorId === viewerId) break;
        clearTyping(conversationId, incoming.actorId);
        onIncoming({ ...incoming, conversationId, eventId });
        break;
      }
      case "receipt":
        if (message.userId === viewerId) cache.readElsewhere();
        else noteReceipt(message.conversationId, message);
        break;
      case "revoked":
        cache.revoke(message.conversationId);
        break;
      case "typing":
        if (message.userId !== viewerId) noteTyping(message);
        break;
      default:
        break;
    }
  };
  const { connectionId, send } = useVitNodeWebSocket(chatsChannel, {
    onMessage,
  });

  React.useEffect(() => {
    const cache = createLiveCache(queryClient, viewerId);
    cacheRef.current = cache;
    bindAcks(queryClient);

    return () => {
      cache.destroy();
      cacheRef.current = null;
      bindAcks(null);
    };
  }, [queryClient, viewerId]);

  React.useEffect(() => {
    const cache = cacheRef.current;
    cache?.setConnected(connectionId !== null);
    setLiveConnection(connectionId, send);
    if (connectionId !== null) {
      cache?.reconcile(hasConnectedRef.current);
      hasConnectedRef.current = true;
    }

    return () => setLiveConnection(null, null);
  }, [connectionId, send, viewerId]);

  React.useEffect(() => {
    if (connectionId !== null) return;
    const refresh = (): void => {
      if (document.visibilityState === "visible") {
        cacheRef.current?.reconcile(false);
      }
    };
    const timer = setInterval(refresh, POLL_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [connectionId]);
};
