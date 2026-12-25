import type { QueryKey } from "@tanstack/react-query";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, refreshInbox } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

/**
 * Runs a change to a conversation, refreshes everything read about it, and says
 * how it went. `alsoRefresh` names other queries the change is part of. With
 * `endsAccess` the conversation itself is not read again, as the answer would be
 * a 404. Resolves to whether it worked.
 */
export const useGroupAction = (
  conversationId: number,
  alsoRefresh: readonly QueryKey[] = [],
) => {
  const viewerId = useViewerId() ?? 0;
  const queryClient = useQueryClient();
  const errorText = useChatsErrorText();
  const t = useTranslations("@vitnode/chats.group");

  return async (
    action: () => Promise<unknown>,
    done: { description: string; title: string },
    { endsAccess = false }: { endsAccess?: boolean } = {},
  ): Promise<boolean> => {
    try {
      await action();
    } catch (error) {
      toast.error(t("action_failed"), { description: errorText(error) });
      await queryClient.invalidateQueries({
        queryKey: chatsKeys.conversation(viewerId, conversationId),
      });

      return false;
    }
    toast.success(done.title, { description: done.description });
    const ownKeys = endsAccess
      ? []
      : [
          chatsKeys.conversation(viewerId, conversationId),
          chatsKeys.members(viewerId, conversationId),
          chatsKeys.invites(viewerId, conversationId),
        ];
    await Promise.all([
      refreshInbox(queryClient, viewerId),
      queryClient.invalidateQueries({ queryKey: chatsKeys.profile(viewerId) }),
      ...[...ownKeys, ...alsoRefresh].map(
        async queryKey => await queryClient.invalidateQueries({ queryKey }),
      ),
    ]);

    return true;
  };
};

/** Forgets a conversation the viewer is no longer in. */
export const useForgetConversation = () => {
  const viewerId = useViewerId() ?? 0;
  const queryClient = useQueryClient();

  return (conversation: Pick<Conversation, "id">) => {
    queryClient.removeQueries({
      queryKey: chatsKeys.everythingOf(viewerId, conversation.id),
    });
  };
};
