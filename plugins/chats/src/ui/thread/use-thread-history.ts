import {
  type QueryClient,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import React from "react";

import type { Conversation } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";

import { readScrollAnchor } from "@/client/drafts";
import {
  chatsKeys,
  peopleOf,
  type ThreadData,
  threadQueryOptions,
} from "@/client/queries";
import { messagesOf, withoutEmptyPages } from "@/client/thread-cache";

import type { JumpTarget, PageState } from "./message-list";

import { messageKey } from "./thread-rows";

/** With more unread than this, the thread opens where they start instead of at the newest. */
const FAR_UNREAD = 30;

type Target =
  | { offset: number; sequence: number; type: "place" }
  | { sequence: number; type: "message" }
  | { type: "unread" };

/** Changes one message in every loaded window of a conversation. */
export const patchMessage = (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
  messageId: number,
  change: (message: ChatMessage) => ChatMessage | null,
): void => {
  queryClient.setQueriesData<ThreadData>(
    { queryKey: chatsKeys.threads(viewerId, conversationId) },
    data =>
      data &&
      withoutEmptyPages({
        ...data,
        pages: data.pages.map(page =>
          page.messages.some(message => message.id === messageId)
            ? {
                ...page,
                messages: page.messages.flatMap(message => {
                  if (message.id !== messageId) return [message];
                  const next = change(message);

                  return next ? [next] : [];
                }),
              }
            : page,
        ),
      }),
  );
};

/** Where a thread opens: the message asked for, the unread ones, or where the reader left. */
const firstView = (
  queryClient: QueryClient,
  viewerId: number,
  { id, lastSequence, viewer }: Conversation,
  jumpToSequence: number | undefined,
): { anchor: null | number; target: null | Target } => {
  if (jumpToSequence !== undefined) {
    return {
      anchor: jumpToSequence,
      target: { sequence: jumpToSequence, type: "message" },
    };
  }
  const unread = lastSequence - viewer.lastReadSequence;
  if (unread > 0) {
    return {
      anchor: unread > FAR_UNREAD ? Math.max(1, viewer.lastReadSequence) : null,
      target: { type: "unread" },
    };
  }
  const place = readScrollAnchor(id);
  if (!place) return { anchor: null, target: null };
  const { messageId, offset, sequence, window } = place;
  const { queryKey } = threadQueryOptions({
    anchor: window,
    conversationId: id,
    viewerId,
  });
  const isLoaded = messagesOf(queryClient.getQueryData(queryKey)).some(
    message => message.id === messageId,
  );

  return {
    // Pages read earlier may be gone by now: then load the ones around it.
    anchor: isLoaded ? window : sequence,
    target: { offset, sequence, type: "place" },
  };
};

const keyOfTarget = (
  target: null | Target,
  messages: readonly ChatMessage[],
  hasUnreadRow: boolean,
): null | string => {
  if (target === null) return null;
  if (target.type === "unread") return hasUnreadRow ? "unread" : null;
  // The exact one may be gone since: land on the next that is left.
  const found =
    messages.find(message => message.sequence >= target.sequence) ??
    messages.at(-1);

  return found ? messageKey(found) : null;
};

/**
 * One window of a conversation's history: the newest messages, or those around
 * a sequence someone jumped to. Another window is loaded before it is shown, so
 * the screen never goes blank on a jump.
 */
export const useThreadHistory = ({
  conversation,
  jumpToSequence,
  viewerId,
}: {
  conversation: Conversation;
  jumpToSequence?: number;
  viewerId: number;
}) => {
  const queryClient = useQueryClient();
  const conversationId = conversation.id;
  const [first] = React.useState(() =>
    firstView(queryClient, viewerId, conversation, jumpToSequence),
  );
  const [anchor, setAnchor] = React.useState(first.anchor);
  const [target, setTarget] = React.useState(first.target);
  const [isJumping, setIsJumping] = React.useState(false);
  const query = useInfiniteQuery(
    threadQueryOptions({ anchor, conversationId, viewerId }),
  );
  const messages = React.useMemo(
    () => messagesOf(query.data as ThreadData | undefined),
    [query.data],
  );
  const people = React.useMemo(
    () => ({ ...conversation.people, ...peopleOf(query.data?.pages) }),
    [conversation.people, query.data],
  );

  const show = async (nextAnchor: null | number, nextTarget: null | Target) => {
    setIsJumping(true);
    try {
      await queryClient.infiniteQuery(
        threadQueryOptions({ anchor: nextAnchor, conversationId, viewerId }),
      );
      setAnchor(nextAnchor);
      setTarget(nextTarget);

      return true;
    } catch {
      return false;
    } finally {
      setIsJumping(false);
    }
  };

  /** Resolves to `false` when the message could not be loaded. */
  const jumpTo = async (sequence: number): Promise<boolean> => {
    const next: Target = { sequence, type: "message" };
    if (messages.some(message => message.sequence === sequence)) {
      setTarget(next);

      return true;
    }

    return await show(sequence, next);
  };

  /** Loads the newest window when this one does not reach it. */
  const showLatest = async (): Promise<boolean> => {
    if (!query.hasNextPage) return true;

    return await show(null, null);
  };

  const jumpFor = (hasUnreadRow: boolean): null | string =>
    keyOfTarget(target, messages, hasUnreadRow);

  const before: PageState = {
    hasError: query.isFetchPreviousPageError,
    hasMore: query.hasPreviousPage,
    isLoading: query.isFetchingPreviousPage,
    load: () => void query.fetchPreviousPage(),
  };
  const after: PageState = {
    hasError: query.isFetchNextPageError,
    hasMore: query.hasNextPage,
    isLoading: query.isFetchingNextPage || isJumping,
    load: () => void query.fetchNextPage(),
  };

  return {
    after,
    anchor,
    before,
    jumpFor,
    jumpTo,
    messages,
    people,
    query,
    showLatest,
    target,
    windowKey: String(anchor ?? "latest"),
  };
};

/** The jump for the list, new only when the request or the row it lands on is. */
export const useJumpTarget = (
  target: null | Target,
  key: null | string,
): JumpTarget | null =>
  React.useMemo(
    () =>
      target && key
        ? {
            isHighlighted: target.type === "message",
            key,
            offset: target.type === "place" ? target.offset : 0,
          }
        : null,
    [key, target],
  );
