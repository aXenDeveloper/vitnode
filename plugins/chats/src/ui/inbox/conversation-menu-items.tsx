import {
  ArchiveIcon,
  ChecksIcon,
  EnvelopeSimpleIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TrayArrowUpIcon,
} from "@phosphor-icons/react/ssr";
import { DropdownMenuItem } from "@vitnode/core/components/ui/dropdown-menu";
import { useTranslations } from "use-intl";

import type { ConversationSummary } from "@/contract/conversations";

import { isUnread, useConversationActions } from "./use-conversation-actions";

/**
 * Mark as read or unread, pin and archive, for any menu about a conversation.
 * Render it inside `DropdownMenuContent`, with the `@vitnode/chats.inbox` and
 * `@vitnode/chats.errors` messages.
 */
export const ConversationMenuItems = ({
  conversation,
  name,
  onArchived,
  viewerId,
}: {
  conversation: Pick<
    ConversationSummary,
    "id" | "lastSequence" | "unreadCount" | "viewer"
  >;
  name: string;
  /** After it was moved out of the inbox, such as to close its window. */
  onArchived?: () => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.actions");
  const actions = useConversationActions(viewerId);
  const unread = isUnread(conversation);
  const { isArchived, isPinned } = conversation.viewer;

  return (
    <>
      <DropdownMenuItem
        onClick={() => actions.setUnread(conversation, !unread)}
      >
        {unread ? (
          <ChecksIcon aria-hidden="true" />
        ) : (
          <EnvelopeSimpleIcon aria-hidden="true" weight="duotone" />
        )}
        {unread ? t("mark_read") : t("mark_unread")}
      </DropdownMenuItem>
      {isArchived ? null : (
        <DropdownMenuItem
          onClick={() => actions.setPinned(conversation, !isPinned)}
        >
          {isPinned ? (
            <PushPinSlashIcon aria-hidden="true" weight="duotone" />
          ) : (
            <PushPinIcon aria-hidden="true" weight="duotone" />
          )}
          {isPinned ? t("unpin") : t("pin")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() => {
          actions.setArchived(conversation, name, !isArchived);
          if (!isArchived) onArchived?.();
        }}
      >
        {isArchived ? (
          <TrayArrowUpIcon aria-hidden="true" weight="duotone" />
        ) : (
          <ArchiveIcon aria-hidden="true" weight="duotone" />
        )}
        {isArchived ? t("unarchive") : t("archive")}
      </DropdownMenuItem>
    </>
  );
};
