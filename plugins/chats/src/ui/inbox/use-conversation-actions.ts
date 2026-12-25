import { useMutation, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ConversationStatePatch } from "@/client/api";
import type { ConversationSummary } from "@/contract/conversations";

import { patchSummary } from "@/client/acks";
import { acknowledge, updateConversationState } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { refreshInbox } from "@/client/queries";

type Target = Pick<
  ConversationSummary,
  "id" | "lastSequence" | "unreadCount" | "viewer"
>;

interface Change {
  conversation: Target;
  readSequence?: number;
  state?: ConversationStatePatch;
}

/** Whether a row counts as unread: new messages, or the member's own marker. */
export const isUnread = ({
  unreadCount,
  viewer,
}: Pick<Target, "unreadCount" | "viewer">): boolean =>
  unreadCount > 0 || viewer.isMarkedUnread;

/** The things a member does to a conversation in their own list. Nobody else sees them. */
export const useConversationActions = (viewerId: number) => {
  const t = useTranslations("@vitnode/chats.inbox.actions");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: async ({ conversation, readSequence, state }: Change) => {
      if (readSequence !== undefined) {
        await acknowledge(conversation.id, { readSequence });
      }
      if (state) await updateConversationState(conversation.id, state);
    },
    onError: error => {
      toast.error(t("failed"), { description: errorText(error) });
    },
    onMutate: ({ conversation, readSequence, state }) => {
      patchSummary(queryClient, viewerId, conversation.id, item => ({
        ...item,
        ...(readSequence === undefined
          ? {}
          : { unreadCount: 0, unreadMentions: 0 }),
        viewer: {
          ...item.viewer,
          isArchived: state?.isArchived ?? item.viewer.isArchived,
          isMarkedUnread: state?.isMarkedUnread ?? item.viewer.isMarkedUnread,
          isPinned: state?.isPinned ?? item.viewer.isPinned,
        },
      }));
    },
    // The list decides where the row belongs now, also after a refusal.
    onSettled: async () => await refreshInbox(queryClient, viewerId),
  });

  return React.useMemo(() => {
    const setArchived = (
      conversation: Target,
      name: string,
      isArchived: boolean,
    ): void => {
      mutate(
        { conversation, state: { isArchived } },
        {
          onSuccess: () => {
            toast.success(isArchived ? t("archived") : t("unarchived"), {
              action: {
                label: t("undo"),
                onClick: () => setArchived(conversation, name, !isArchived),
              },
              description: name,
            });
          },
        },
      );
    };

    return {
      setArchived,
      setPinned: (conversation: Target, isPinned: boolean) => {
        mutate({ conversation, state: { isPinned } });
      },
      setUnread: (conversation: Target, unread: boolean) => {
        mutate({
          conversation,
          ...(!unread && conversation.unreadCount > 0
            ? { readSequence: conversation.lastSequence }
            : {}),
          ...(unread || conversation.viewer.isMarkedUnread
            ? { state: { isMarkedUnread: unread } }
            : {}),
        });
      },
    };
  }, [mutate, t]);
};
