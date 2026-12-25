import { useInfiniteQuery } from "@tanstack/react-query";
import React from "react";

import type { ChatMessage, ContentReference } from "@/contract/messages";

import {
  readDraft,
  type ThreadDraft,
  useDraft,
  writeDraft,
} from "@/client/drafts";
import { type ThreadData, threadQueryOptions } from "@/client/queries";
import { messagesOf } from "@/client/thread-cache";

/**
 * What goes with the text being written: the message it answers, the page it is
 * about, or the message it changes. The first two are part of the draft, so
 * they survive closing the window.
 */
export const useComposeState = ({
  conversationId,
  messages,
  viewerId,
}: {
  conversationId: number;
  messages: readonly ChatMessage[];
  viewerId: number;
}) => {
  const target = React.useMemo(() => ({ conversationId }), [conversationId]);
  // Live: sharing a page puts it in the draft of a thread that may be open.
  const context = useDraft(target)?.context ?? null;
  const [waitingReplyId, setWaitingReplyId] = React.useState(
    () => readDraft(target)?.replyToId ?? null,
  );
  const [reply, setReplyState] = React.useState<ChatMessage | null>(null);
  const [editing, setEditing] = React.useState<ChatMessage | null>(null);

  // A draft holds only the id of the message; the thread has the rest.
  if (waitingReplyId !== null && messages.length > 0) {
    setWaitingReplyId(null);
    setReplyState(messages.find(({ id }) => id === waitingReplyId) ?? null);
  }
  const editedNow = editing && messages.find(({ id }) => id === editing.id);
  if (editedNow?.isDeleted) setEditing(null);
  const isReply = ({ id }: ChatMessage) => id === reply?.id;
  const loaded = messages.find(isReply);
  // Not among the loaded messages: removed, or the thread shows another part of
  // its history. Only the server can tell, and live changes reach this window too.
  const around = useInfiniteQuery({
    ...threadQueryOptions({
      anchor: reply?.sequence ?? null,
      conversationId,
      viewerId,
    }),
    enabled: reply !== null && !loaded,
  });
  const answered =
    loaded ?? messagesOf(around.data as ThreadData | undefined).find(isReply);

  const keep = (change: Partial<ThreadDraft>) => {
    const next = { body: null, ...readDraft(target), ...change };
    const isEmpty = !next.body && !next.context && !next.replyToId;
    writeDraft(target, isEmpty ? null : next);
  };
  const setReply = (message: ChatMessage | null) => {
    setWaitingReplyId(null);
    setReplyState(message);
    keep({ replyToId: message?.id ?? null });
  };
  const isReplyGone =
    reply !== null && (answered ? answered.isDeleted : around.isSuccess);
  React.useEffect(() => {
    if (!isReplyGone) return;
    const { replyToId: _gone, ...draft } = readDraft(target) ?? { body: null };
    writeDraft(target, draft.body || draft.context ? draft : null);
  }, [isReplyGone, target]);
  const setContext = (next: ContentReference | null) => {
    keep({ context: next });
  };

  return {
    context,
    editing,
    // The text as it is now: it may have been edited since.
    reply: isReplyGone ? null : (answered ?? reply),
    setContext,
    setEditing,
    setReply,
    target,
  };
};
