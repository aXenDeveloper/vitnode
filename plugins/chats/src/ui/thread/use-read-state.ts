import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type { Conversation } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";

import { patchSummary, reportRead } from "@/client/acks";
import { updateConversationState } from "@/client/api";
import { isViewing } from "@/client/focus";

import type { MessageListHandle } from "./message-list";

import { useIsViewing } from "./use-is-viewing";
import { useStableCallback } from "./use-stable-callback";

interface Boundary {
  after: number;
  /** Unread messages when it was drawn; what is loaded may be only part of them. */
  count: number;
}

/**
 * Where unread starts, frozen while the thread is open, and how far the member
 * has really seen: only messages on screen, in a window they are looking at.
 */
export const useReadState = ({
  conversation,
  listRef,
  messages,
  viewerId,
}: {
  conversation: Conversation;
  listRef: React.RefObject<MessageListHandle | null>;
  messages: readonly ChatMessage[];
  viewerId: number;
}) => {
  const queryClient = useQueryClient();
  const { id, kind, lastSequence, unreadCount, viewer } = conversation;
  const isViewed = useIsViewing(id, kind);
  const [boundary, setBoundary] = React.useState<Boundary | null>(() =>
    lastSequence > viewer.lastReadSequence
      ? { after: viewer.lastReadSequence, count: unreadCount }
      : null,
  );
  const reported = React.useRef(viewer.lastReadSequence);

  const report = useStableCallback(() => {
    if (!isViewing(id, kind)) return;
    const sequence = listRef.current?.readThrough() ?? null;
    if (sequence === null || sequence <= reported.current) return;
    reported.current = sequence;
    if (sequence > viewer.lastReadSequence) reportRead(id, sequence);
  });

  // Opening a conversation that was marked as unread by hand clears the mark.
  const { isMarkedUnread } = viewer;
  React.useEffect(() => {
    if (!isViewed || !isMarkedUnread) return;
    patchSummary(queryClient, viewerId, id, item => ({
      ...item,
      viewer: { ...item.viewer, isMarkedUnread: false },
    }));
    // Only a mark: the next look at the conversation tries again.
    updateConversationState(id, { isMarkedUnread: false }).catch(
      () => undefined,
    );
  }, [id, isMarkedUnread, isViewed, queryClient, viewerId]);

  React.useEffect(() => {
    if (isViewed) report();
  }, [isViewed, report]);

  const loadedUnread = boundary
    ? messages.filter(
        message =>
          message.sequence > boundary.after &&
          message.senderId !== viewerId &&
          !message.system,
      ).length
    : 0;

  return {
    isViewed,
    /**
     * Moves the divider to the end once everything is read, so what arrives
     * while the member is away has its own when they return.
     */
    refreeze: () => {
      const newest = messages.at(-1)?.sequence ?? 0;
      if (newest > 0 && viewer.lastReadSequence >= newest) {
        setBoundary({ after: newest, count: 0 });
      }
    },
    report,
    unreadAfter: boundary?.after ?? null,
    unreadCount: boundary ? Math.max(boundary.count, loadedUnread) : 0,
  };
};
