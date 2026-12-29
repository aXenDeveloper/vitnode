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
 * Lets go of pages that lost every message: paging goes on from the messages at
 * both ends, so an empty page there would cut off what lies beyond it.
 */
export const withoutEmptyPages = (data: ThreadData): ThreadData => {
  const { pageParams, pages } = data;
  if (pages.every(page => page.messages.length > 0)) return data;
  const filled = pages.flatMap((page, index) =>
    page.messages.length > 0 ? [index] : [],
  );
  const kept = filled.length > 0 ? filled : [pages.length - 1];

  return {
    pageParams: kept.map(index => pageParams[index]),
    pages: kept.map((index, position) => ({
      ...pages[index],
      ...(position === 0 && { hasBefore: pages[0].hasBefore }),
      ...(position === kept.length - 1 && {
        hasAfter: pages[pages.length - 1].hasAfter,
      }),
    })),
  };
};

/** Nothing is left of this window, but there is more to read around it. */
const isCutOff = ({ pages }: ThreadData): boolean =>
  pages.every(page => page.messages.length === 0) &&
  Boolean(pages[0]?.hasBefore || pages.at(-1)?.hasAfter);

/**
 * Merges changes into loaded pages: known messages are replaced, removed ones
 * dropped, quotes of them too, and new ones added where they fit. A new message past a gap that is
 * not loaded yet is left out; paging forward brings it.
 */
export const mergeChanges = (
  data: ThreadData,
  changes: Pick<
    MessageChanges,
    "keptFrom" | "messages" | "mutation" | "people" | "removedIds"
  >,
): ThreadData => {
  const removed = new Set(changes.removedIds);
  const isGone = ({ id, sequence }: { id: number; sequence: number }) =>
    removed.has(id) || sequence < changes.keptFrom;
  const changed = new Map(changes.messages.map(item => [item.id, item]));
  const placed = new Set<number>();
  const withoutQuote = (message: ChatMessage): ChatMessage =>
    message.replyTo?.state === "available" && isGone(message.replyTo)
      ? { ...message, replyTo: { state: "unavailable" } }
      : message;

  const pages = data.pages.map(page => ({
    ...page,
    messages: page.messages.flatMap(message => {
      if (isGone(message)) return [];
      const next = changed.get(message.id);
      if (!next) return [withoutQuote(message)];
      placed.add(next.id);

      // Answers may overtake each other: an older one never wins, and nothing
      // brings back a deleted message.
      const isOlder =
        next.version < message.version ||
        (message.isDeleted && !next.isDeleted);

      return [withoutQuote(isOlder ? message : next)];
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

  return withoutEmptyPages({ ...data, pages });
};

/** The oldest change counter any loaded page reflects: what to ask changes since. */
const cursorOf = (data: ThreadData): number =>
  Math.min(...data.pages.map(page => page.mutation));

/** The oldest and newest sequence the loaded pages show or quote. */
const rangeOf = (data: ThreadData): { from: number; to: number } => {
  let from = Infinity;
  let to = 0;
  for (const { messages } of data.pages) {
    for (const { replyTo, sequence } of messages) {
      from = Math.min(
        from,
        sequence,
        replyTo?.state === "available" ? replyTo.sequence : sequence,
      );
      to = Math.max(to, sequence);
    }
  }

  return { from: Math.min(from, to), to };
};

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
/** Messages the server said the member no longer sees. Nothing shows a hidden one again. */
const confirmedGone = new Set<number>();

const syncOnce = async (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
): Promise<void> => {
  const threads = loadedThreads(queryClient, viewerId, conversationId);
  // One question for each window: they may be far apart in a long history.
  await Promise.all(
    threads.map(async ({ data, queryKey }) => {
      const changes = await getMessageChanges(conversationId, {
        ...rangeOf(data),
        since: cursorOf(data),
      });
      if (changes.reset) {
        await queryClient.resetQueries({ exact: true, queryKey });

        return;
      }
      for (const id of changes.removedIds) confirmedGone.add(id);
      queryClient.setQueryData<ThreadData>(queryKey, current =>
        current ? mergeChanges(current, changes) : current,
      );
      const left = queryClient.getQueryData<ThreadData>(queryKey);
      if (left && isCutOff(left)) {
        await queryClient.resetQueries({ exact: true, queryKey });
      }
    }),
  );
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

/**
 * Whether the pages can take what a request answered with. The changes read
 * meanwhile know more about the same version: reactions, or that it was deleted.
 */
const takes = (data: ThreadData, message: ChatMessage): boolean => {
  const held = messagesOf(data).find(({ id }) => id === message.id);

  // An edited message that is not here any more was removed meanwhile, and a
  // slow answer to a send may come after the message was hidden elsewhere.
  return held
    ? held.version < message.version
    : message.editedAt === null && !confirmedGone.has(message.id);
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
      data && takes(data, message)
        ? // The counter stays: other changes up to it have not been read.
          mergeChanges(data, {
            keptFrom: 0,
            messages: [message],
            mutation: 0,
            people: {},
            removedIds: [],
          })
        : data,
    );
  }
};
