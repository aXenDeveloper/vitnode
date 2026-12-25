import type { QueryClient } from "@tanstack/react-query";

import type {
  ChatMessage,
  MessageChanges,
  MessagePage,
} from "@/contract/messages";

import type { ThreadData } from "./queries";

import { getMessageChanges } from "./api";
import { chatsKeys } from "./queries";

const bySequence = (a: ChatMessage, b: ChatMessage) => a.sequence - b.sequence;

/** Every message of the loaded pages once, oldest first. */
export const messagesOf = (data: ThreadData | undefined): ChatMessage[] => {
  const byId = new Map<number, ChatMessage>();
  for (const page of data?.pages ?? []) {
    for (const message of page.messages) {
      const known = byId.get(message.id);
      if (!known || known.version <= message.version) {
        byId.set(message.id, message);
      }
    }
  }

  return [...byId.values()].sort(bySequence);
};

const holds = (page: MessagePage, sequence: number): boolean => {
  const first = page.messages[0]?.sequence;
  const last = page.messages.at(-1)?.sequence;

  return (
    first !== undefined &&
    last !== undefined &&
    sequence >= first &&
    sequence <= last
  );
};

/**
 * Merges changes into loaded pages: known messages are replaced, removed ones
 * dropped, and new ones added where they fit. A new message past a gap that is
 * not loaded yet is left out; paging forward brings it.
 */
export const mergeChanges = (
  data: ThreadData,
  changes: Pick<
    MessageChanges,
    "messages" | "mutation" | "people" | "removedIds"
  >,
): ThreadData => {
  const removed = new Set(changes.removedIds);
  const changed = new Map(changes.messages.map(item => [item.id, item]));
  const placed = new Set<number>();

  const pages = data.pages.map(page => ({
    ...page,
    messages: page.messages.flatMap(message => {
      if (removed.has(message.id)) return [];
      const next = changed.get(message.id);
      if (!next) return [message];
      placed.add(next.id);

      // Answers may overtake each other: an older one never wins.
      return [next.version < message.version ? message : next];
    }),
    mutation: Math.max(page.mutation, changes.mutation),
  }));

  const lastIndex = pages.length - 1;
  for (const message of [...changed.values()].sort(bySequence)) {
    if (placed.has(message.id)) continue;
    const newest = pages[lastIndex];
    const isNewest =
      !newest.hasAfter &&
      message.sequence > (newest.messages.at(-1)?.sequence ?? 0);
    const index = isNewest
      ? lastIndex
      : pages.findIndex(page => holds(page, message.sequence));
    if (index === -1) continue;
    pages[index] = {
      ...pages[index],
      messages: [...pages[index].messages, message].sort(bySequence),
    };
  }
  if (lastIndex >= 0) {
    pages[lastIndex] = {
      ...pages[lastIndex],
      people: { ...pages[lastIndex].people, ...changes.people },
    };
  }

  return { ...data, pages };
};

/** The oldest change counter any loaded page reflects: what to ask changes since. */
const cursorOf = (data: ThreadData): number =>
  Math.min(...data.pages.map(page => page.mutation));

const loadedThreads = (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
) =>
  queryClient
    .getQueriesData<ThreadData>({
      queryKey: chatsKeys.threads(viewerId, conversationId),
    })
    .flatMap(([queryKey, data]) =>
      data && data.pages.length > 0 ? [{ data, queryKey }] : [],
    );

const running = new Map<string, Promise<void>>();
const again = new Set<string>();

const syncOnce = async (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
): Promise<void> => {
  const threads = loadedThreads(queryClient, viewerId, conversationId);
  if (threads.length === 0) return;
  const since = Math.min(...threads.map(({ data }) => cursorOf(data)));
  const changes = await getMessageChanges(conversationId, since);
  if (changes.reset) {
    await queryClient.resetQueries({
      queryKey: chatsKeys.threads(viewerId, conversationId),
    });

    return;
  }
  for (const { queryKey } of threads) {
    queryClient.setQueryData<ThreadData>(queryKey, data =>
      data ? mergeChanges(data, changes) : data,
    );
  }
};

/**
 * Brings every loaded window of a conversation up to date with what changed on
 * the server. Safe to call often: one request at a time per conversation, and a
 * call during one asks once more after it. Does nothing for a thread that is
 * not loaded.
 */
export const syncThread = async (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
): Promise<void> => {
  const key = `${viewerId}:${conversationId}`;
  const current = running.get(key);
  if (current) {
    again.add(key);

    return await current;
  }
  const run = (async () => {
    do {
      again.delete(key);
      await syncOnce(queryClient, viewerId, conversationId);
    } while (again.has(key));
  })().finally(() => {
    running.delete(key);
    again.delete(key);
  });
  running.set(key, run);

  return await run;
};

/** Puts one message the API answered with into the loaded pages, such as a sent or edited one. */
export const placeMessage = (
  queryClient: QueryClient,
  viewerId: number,
  message: ChatMessage,
): void => {
  for (const { queryKey } of loadedThreads(
    queryClient,
    viewerId,
    message.conversationId,
  )) {
    queryClient.setQueryData<ThreadData>(queryKey, data =>
      data
        ? // The counter stays: other changes up to it have not been read.
          mergeChanges(data, {
            messages: [message],
            mutation: 0,
            people: {},
            removedIds: [],
          })
        : data,
    );
  }
};
