import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import type {
  Conversation,
  ConversationSummary,
  InboxPage,
} from "@/contract/conversations";

import { acknowledge } from "./api";
import { isDocumentActive } from "./focus";
import { chatsKeys } from "./queries";
import { boundViewer, onViewerChange } from "./viewer";

const FLUSH_MS = 600;
const CHANNEL = "vitnode-chats-acks";

interface Progress {
  deliveredSequence: number;
  readSequence: number;
}
interface AckMessage extends Progress {
  conversationId: number;
  viewerId: number;
}

const NONE: Progress = { deliveredSequence: 0, readSequence: 0 };
/** What is still to be sent, what a request carries now, and what the server knows. */
const wanted = new Map<number, Progress>();
const acknowledged = new Map<number, Progress>();
let timer: ReturnType<typeof setTimeout> | undefined;
let isFlushing = false;
let client: null | QueryClient = null;
let channel: BroadcastChannel | null = null;

const furthest = (a: Progress, b: Progress): Progress => ({
  deliveredSequence: Math.max(a.deliveredSequence, b.deliveredSequence),
  readSequence: Math.max(a.readSequence, b.readSequence),
});

const isBehind = (known: Progress, next: Progress): boolean =>
  next.deliveredSequence > known.deliveredSequence ||
  next.readSequence > known.readSequence;

const remember = (conversationId: number, progress: Progress): void => {
  acknowledged.set(
    conversationId,
    furthest(acknowledged.get(conversationId) ?? NONE, progress),
  );
};

// Tabs receive the same events: one that hears another tab's ack skips its own.
const shareWithTabs = (): BroadcastChannel | null => {
  if (channel || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL);
  channel.addEventListener("message", (event: MessageEvent<AckMessage>) => {
    if (event.data.viewerId !== boundViewer()) return;
    remember(event.data.conversationId, event.data);
  });

  return channel;
};

/** Puts a changed row into every loaded inbox list and the conversation itself. */
export const patchSummary = (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
  change: (summary: ConversationSummary) => ConversationSummary,
): void => {
  queryClient.setQueriesData<InfiniteData<InboxPage>>(
    { queryKey: chatsKeys.inboxes(viewerId) },
    data =>
      data && {
        ...data,
        pages: data.pages.map(page =>
          page.conversations.some(item => item.id === conversationId)
            ? {
                ...page,
                conversations: page.conversations.map(item =>
                  item.id === conversationId ? change(item) : item,
                ),
              }
            : page,
        ),
      },
  );
  queryClient.setQueryData<Conversation>(
    chatsKeys.conversation(viewerId, conversationId),
    item => item && { ...item, ...change(item) },
  );
};

const flush = async (): Promise<void> => {
  timer = undefined;
  if (isFlushing) return;
  isFlushing = true;
  const viewerId = boundViewer();
  const batch = [...wanted];
  wanted.clear();
  try {
    for (const [conversationId, progress] of batch) {
      if (viewerId === null || boundViewer() !== viewerId) return;
      const known = acknowledged.get(conversationId) ?? NONE;
      if (!isBehind(known, progress)) continue;
      const isRead = progress.readSequence > known.readSequence;
      try {
        // Sequences only ever move forward, so one after the other is safe.
        // oxlint-disable-next-line no-await-in-loop
        const result = await acknowledge(conversationId, {
          ...(progress.deliveredSequence > known.deliveredSequence
            ? { deliveredSequence: progress.deliveredSequence }
            : {}),
          ...(isRead ? { readSequence: progress.readSequence } : {}),
        });
        remember(conversationId, progress);
        shareWithTabs()?.postMessage({
          ...progress,
          conversationId,
          viewerId,
        } satisfies AckMessage);
        if (!isRead || !client || boundViewer() !== viewerId) continue;
        patchSummary(client, viewerId, conversationId, item => ({
          ...item,
          unreadCount: result.unreadCount,
          unreadMentions: result.unreadCount === 0 ? 0 : item.unreadMentions,
          viewer: {
            ...item.viewer,
            lastReadSequence: result.lastReadSequence,
          },
        }));
        void client.invalidateQueries({ queryKey: chatsKeys.badge(viewerId) });
      } catch {
        // Not worth telling the member. The position is still unsent, so the
        // next message they see, or the next focus, sends it again.
      }
    }
  } finally {
    isFlushing = false;
    if (wanted.size > 0) schedule();
  }
};

const schedule = (): void => {
  timer ??= setTimeout(() => void flush(), FLUSH_MS);
};

const want = (conversationId: number, progress: Progress): void => {
  shareWithTabs();
  if (!isBehind(acknowledged.get(conversationId) ?? NONE, progress)) return;
  wanted.set(
    conversationId,
    furthest(wanted.get(conversationId) ?? NONE, progress),
  );
  schedule();
};

/** The client acks patch after they are accepted. Set by the live controller. */
export const bindAcks = (queryClient: QueryClient | null): void => {
  client = queryClient;
};

/**
 * The viewer has seen a conversation up to a message. Call it only for messages
 * that entered the viewport of an expanded thread; it ignores the call unless
 * this browser window is in front with the tab showing. Batched, and a position
 * never moves back. The global chat's position is private like any other.
 */
export const reportRead = (conversationId: number, sequence: number): void => {
  if (!isDocumentActive()) return;
  want(conversationId, { deliveredSequence: 0, readSequence: sequence });
};

/** This signed-in browser received a direct or group message. Never call it for the global chat. */
export const reportDelivered = (
  conversationId: number,
  sequence: number,
): void => {
  want(conversationId, { deliveredSequence: sequence, readSequence: 0 });
};

/** Watches which messages of a thread are actually seen. */
export interface ReadObserver {
  disconnect: () => void;
  /** Starts watching a message's element; returns the function that stops it. */
  observe: (element: Element, sequence: number) => () => void;
}

/**
 * Reports a thread as read up to the newest message inside `root`'s viewport.
 * Messages seen while the window was in the background count when the member
 * comes back to it, not before.
 *
 * @example
 * const reader = createReadObserver({ conversationId, root: scroller });
 * const stop = reader.observe(rowElement, message.sequence);
 */
export const createReadObserver = ({
  conversationId,
  root,
}: {
  conversationId: number;
  root: Element;
}): ReadObserver => {
  const sequences = new Map<Element, number>();
  const visible = new Set<Element>();

  const report = (): void => {
    const seen = [...visible].map(element => sequences.get(element) ?? 0);
    if (seen.length > 0) reportRead(conversationId, Math.max(...seen));
  };
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      report();
    },
    // A message taller than the window never fits, so its end is what counts.
    { root, rootMargin: "0px 0px -8px 0px", threshold: [0, 1] },
  );
  window.addEventListener("focus", report);
  document.addEventListener("visibilitychange", report);

  return {
    disconnect: () => {
      observer.disconnect();
      window.removeEventListener("focus", report);
      document.removeEventListener("visibilitychange", report);
    },
    observe: (element, sequence) => {
      sequences.set(element, sequence);
      observer.observe(element);

      return () => {
        sequences.delete(element);
        visible.delete(element);
        observer.unobserve(element);
      };
    },
  };
};

onViewerChange(() => {
  clearTimeout(timer);
  timer = undefined;
  wanted.clear();
  acknowledged.clear();
});
