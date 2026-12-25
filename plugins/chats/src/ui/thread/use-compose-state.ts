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
  isLoaded,
  messages,
  viewerId,
}: {
  conversationId: number;
  /** Whether `messages` are there yet: none can also mean none are left. */
  isLoaded: boolean;
  messages: readonly ChatMessage[];
  viewerId: number;
}) => {
  const target = React.useMemo(() => ({ conversationId }), [conversationId]);
  // Live: sharing a page puts it in the draft of a thread that may be open.
  const draft = useDraft(target);
  const replyTo = draft?.replyTo ?? null;
  const [editing, setEditing] = React.useState<ChatMessage | null>(null);

  const editedNow = editing && messages.find(({ id }) => id === editing.id);
  if (editedNow?.isDeleted) setEditing(null);

  const isReply = ({ id }: ChatMessage) => id === replyTo?.id;
  const loaded = messages.find(isReply);
  // Not among the loaded messages: removed, or the thread shows another part of
  // its history. Only the server can tell, and live changes reach this window too.
  const around = useInfiniteQuery({
    ...threadQueryOptions({
      anchor: replyTo?.sequence ?? null,
      conversationId,
      viewerId,
    }),
    enabled: replyTo !== null && isLoaded && !loaded,
  });
  const answered =
    loaded ?? messagesOf(around.data as ThreadData | undefined).find(isReply);
  const isReplyGone =
    replyTo !== null &&
    (answered ? answered.isDeleted : isLoaded && around.isSuccess);

  const keep = React.useCallback(
    (change: Partial<ThreadDraft>) => {
      const next = { body: null, ...readDraft(target), ...change };
      const isEmpty = !next.body && !next.context && !next.replyTo;
      writeDraft(target, isEmpty ? null : next);
    },
    [target],
  );
  React.useEffect(() => {
    if (isReplyGone) keep({ replyTo: null });
  }, [isReplyGone, keep]);

  return {
    context: draft?.context ?? null,
    editing,
    /** The message it answers; `message` is missing until it is known to be there still. */
    reply:
      replyTo === null || isReplyGone
        ? null
        : { ...replyTo, message: answered ?? null },
    setContext: (context: ContentReference | null) => {
      keep({ context });
    },
    setEditing,
    setReply: (message: ChatMessage | null) => {
      keep({
        replyTo: message && {
          id: message.id,
          senderId: message.senderId,
          sequence: message.sequence,
        },
      });
    },
    target,
  };
};
