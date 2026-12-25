import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";
import type {
  ChatFile,
  ChatMessage,
  ContentReference,
  SendMessageInput,
} from "@/contract/messages";
import type { ViewerProfile } from "@/contract/settings";

import {
  ChatsRequestError,
  deleteMessage,
  editMessage,
  sendChatMessage,
  setMessagePinned,
  setReaction,
} from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { useLiveConnection } from "@/client/live-store";
import { chatsKeys, refreshInbox } from "@/client/queries";
import { placeMessage } from "@/client/thread-cache";

import { startCooldown } from "../composer/cooldown";
import { newClientId } from "./client-id";
import { markFresh, unmarkFresh } from "./fresh-messages";
import { copyableText } from "./message-text";
import {
  discardOutgoing,
  outboxKey,
  retryOutgoing,
  sendOutgoing,
} from "./outbox";
import { patchMessage } from "./use-thread-history";

const SECOND_MS = 1000;

const toggled = (
  reactions: ChatMessage["reactions"],
  emoji: string,
  isOn: boolean,
): ChatMessage["reactions"] => {
  const known = reactions.find(item => item.emoji === emoji);
  if (!known)
    return isOn ? [...reactions, { count: 1, emoji, mine: true }] : reactions;

  return reactions
    .map(item =>
      item === known
        ? { ...item, count: item.count + (isOn ? 1 : -1), mine: isOn }
        : item,
    )
    .filter(item => item.count > 0);
};

/**
 * Everything a member can do to messages of one thread. What is easy to undo is
 * shown at once and taken back when the server refuses.
 */
export const useThreadActions = ({
  conversation,
  profile,
  viewerId,
}: {
  conversation: Conversation;
  profile: undefined | ViewerProfile;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const tComposer = useTranslations("@vitnode/chats.composer");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const isLive = useLiveConnection() !== null;
  const conversationId = conversation.id;
  const key = outboxKey(viewerId, conversationId);

  const patch = (
    messageId: number,
    change: (message: ChatMessage) => ChatMessage | null,
  ) => {
    patchMessage(queryClient, viewerId, conversationId, messageId, change);
  };
  const fail = (title: string, error: unknown) => {
    toast.error(title, { description: errorText(error) });
  };

  const deliver = async (input: SendMessageInput) => {
    try {
      const message = await sendChatMessage(conversationId, input);
      unmarkFresh(`client:${input.clientId}`);
      placeMessage(queryClient, viewerId, message);
    } catch (error) {
      if (error instanceof ChatsRequestError && error.retryAt) {
        startCooldown(conversationId, error.retryAt.getTime());
      }
      throw error;
    }
    // Moderators of the global chat are not slowed down.
    const slowSeconds =
      conversation.kind === "global" && !profile?.limits.canModerateGlobal
        ? (profile?.settings.globalSlowModeSeconds ?? 0)
        : 0;
    if (slowSeconds > 0) {
      startCooldown(conversationId, Date.now() + slowSeconds * SECOND_MS);
    }
    // With a socket the server's own signal does this.
    if (!isLive) void refreshInbox(queryClient, viewerId);
  };

  return {
    copy: async (messages: readonly ChatMessage[]) => {
      try {
        await navigator.clipboard.writeText(
          messages
            .map(message => copyableText(message.body))
            .filter(Boolean)
            .join("\n\n"),
        );
        toast.success(t("actions.copied"), {
          description: t("actions.copied_desc"),
        });
      } catch {
        toast.error(t("actions.copy_failed"), {
          description: t("actions.copy_failed_desc"),
        });
      }
    },

    discard: (clientId: string) => {
      discardOutgoing(key, clientId);
    },

    /** Removes messages one by one and resolves to whether all of them went. */
    remove: async (
      ids: readonly number[],
      options: { reason?: string; scope: "all" | "me" },
    ): Promise<boolean> => {
      const results = await Promise.allSettled(
        ids.map(async messageId => {
          await deleteMessage({ conversationId, messageId }, options);
          patch(messageId, message =>
            options.scope === "me"
              ? null
              : {
                  ...message,
                  body: null,
                  context: null,
                  files: [],
                  isDeleted: true,
                  isPinned: false,
                  reactions: [],
                  replyTo: null,
                },
          );
        }),
      );
      const failed = results.find(result => result.status === "rejected");
      if (failed) fail(t("failed.delete"), failed.reason);

      return !failed;
    },

    react: async (message: ChatMessage, emoji: string) => {
      const isOn = !message.reactions.some(
        item => item.emoji === emoji && item.mine,
      );
      const ref = { conversationId, messageId: message.id };
      patch(message.id, current => ({
        ...current,
        reactions: toggled(current.reactions, emoji, isOn),
      }));
      try {
        const { reactions } = await setReaction(ref, { emoji, isOn });
        patch(message.id, current => ({ ...current, reactions }));
      } catch (error) {
        patch(message.id, current => ({
          ...current,
          reactions: toggled(current.reactions, emoji, !isOn),
        }));
        fail(t("failed.reaction"), error);
      }
    },

    retry: (clientId: string) => {
      retryOutgoing(key, clientId, deliver);
    },

    saveEdit: async (
      { id, version }: ChatMessage,
      body: RichTextDocument,
    ): Promise<boolean> => {
      try {
        placeMessage(
          queryClient,
          viewerId,
          await editMessage(
            { conversationId, messageId: id },
            { body, version },
          ),
        );

        return true;
      } catch (error) {
        fail(tComposer("edit.failed"), error);

        return false;
      }
    },

    send: ({
      body,
      context,
      files,
      replyTo,
    }: {
      body: RichTextDocument;
      /** The page it is about. */
      context: ContentReference | null;
      files: ChatFile[];
      replyTo: ChatMessage["replyTo"];
    }) => {
      const clientId = newClientId();
      markFresh(`client:${clientId}`);
      sendOutgoing(
        key,
        {
          files,
          input: {
            body,
            clientId,
            context,
            fileIds: files.map(file => file.id),
            replyToId: replyTo?.state === "available" ? replyTo.id : null,
          },
          replyTo,
        },
        deliver,
      );
    },

    setPinned: async (message: ChatMessage, isPinned: boolean) => {
      patch(message.id, current => ({ ...current, isPinned }));
      try {
        await setMessagePinned(
          { conversationId, messageId: message.id },
          isPinned,
        );
        void queryClient.invalidateQueries({
          queryKey: chatsKeys.pins(viewerId, conversationId),
        });
      } catch (error) {
        patch(message.id, current => ({ ...current, isPinned: !isPinned }));
        fail(t(isPinned ? "failed.pin" : "failed.unpin"), error);
      }
    },
  };
};
