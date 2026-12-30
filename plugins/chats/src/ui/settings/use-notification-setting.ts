import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ConversationStatePatch } from "@/client/api";
import type {
  Conversation,
  ConversationSummary,
} from "@/contract/conversations";

import { updateConversationState } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import {
  chatsKeys,
  conversationQueryOptions,
  globalChatQueryOptions,
  refreshInbox,
} from "@/client/queries";
import { useViewerId } from "@/client/viewer";

/**
 * Changes how one conversation notifies the viewer. The new choice shows at
 * once and goes back if the server refuses it.
 */
export const useNotificationSetting = (
  conversation: Pick<ConversationSummary, "id" | "kind">,
) => {
  const viewerId = useViewerId() ?? 0;
  const queryClient = useQueryClient();
  const errorText = useChatsErrorText();
  const t = useTranslations("@vitnode/chats.settings.mute");
  const { id, kind } = conversation;
  const { queryKey } = conversationQueryOptions(viewerId, id);

  const apply = (viewer: Partial<ConversationSummary["viewer"]>) => {
    const merge = <Item extends ConversationSummary>(item: Item): Item => ({
      ...item,
      viewer: { ...item.viewer, ...viewer },
    });
    queryClient.setQueryData<Conversation>(
      queryKey,
      current => current && merge(current),
    );
    if (kind === "global") {
      queryClient.setQueryData(
        globalChatQueryOptions(viewerId).queryKey,
        current =>
          current?.conversation
            ? { conversation: merge(current.conversation) }
            : current,
      );
    }
  };

  return useMutation({
    mutationFn: async (patch: ConversationStatePatch) =>
      await updateConversationState(id, patch),
    onError: error => {
      toast.error(t("failed"), { description: errorText(error) });
    },
    onMutate: patch => {
      apply({
        ...(patch.mutedUntil === undefined
          ? {}
          : { mutedUntil: patch.mutedUntil }),
        ...(patch.notificationOverride
          ? {
              notificationMode: patch.notificationOverride,
              notificationOverride: patch.notificationOverride,
            }
          : {}),
      });
    },
    onSettled: async () => {
      await Promise.all([
        refreshInbox(queryClient, viewerId),
        queryClient.invalidateQueries({ queryKey }),
        kind === "global"
          ? queryClient.invalidateQueries({
              queryKey: chatsKeys.global(viewerId),
            })
          : undefined,
      ]);
    },
    onSuccess: summary => {
      apply(summary.viewer);
      toast.success(t("saved"), {
        description: t(`saved_${summary.viewer.notificationMode}`),
        id: `chats-mute-${id}`,
      });
    },
  });
};
