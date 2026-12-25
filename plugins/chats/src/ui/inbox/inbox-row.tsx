import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  AtIcon,
  BellSlashIcon,
  DotsThreeIcon,
  PushPinIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ConversationSummary } from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";

import { useTyping } from "@/client/live-store";

import { ConversationAvatar } from "./conversation-avatar";
import { useConversationLabels, useListTime } from "./conversation-label";
import { ConversationMenuItems } from "./conversation-menu-items";
import { isUnread } from "./use-conversation-actions";

const AVATAR_SIZE = 40;

const isPlainClick = (event: React.MouseEvent): boolean =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

const Preview = ({
  conversation,
  people,
  viewerId,
}: {
  conversation: ConversationSummary;
  people: ChatPeople;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.row");
  const labels = useConversationLabels();
  const typing = useTyping(conversation.id);
  const className = "min-w-0 flex-1 truncate text-sm leading-5";

  if (typing.length > 0) {
    return (
      <span className={cn(className, "text-primary")}>
        {conversation.kind === "direct"
          ? t("typing")
          : t("typing_names", {
              count: typing.length,
              name: labels.personName(typing[0], people),
            })}
      </span>
    );
  }

  return (
    <span
      className={cn(
        className,
        isUnread(conversation) ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {labels.previewOf(conversation, people, viewerId)}
    </span>
  );
};

/** The unread count, a dot for a manual marker, and an @ when the member was named. */
const UnreadMark = ({
  conversation,
}: {
  conversation: ConversationSummary;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.row");
  const { unreadCount, unreadMentions, viewer } = conversation;
  if (!isUnread(conversation)) return null;

  return (
    <span className="ms-auto flex shrink-0 items-center gap-1">
      {unreadMentions > 0 ? (
        <span
          aria-label={t("mentioned")}
          className="text-primary flex"
          role="img"
        >
          <AtIcon aria-hidden="true" className="size-4" />
        </span>
      ) : null}
      {unreadCount > 0 ? (
        <Badge
          aria-label={t("unread", { count: unreadCount })}
          count={unreadCount}
          variant={viewer.notificationMode === "none" ? "secondary" : "default"}
        />
      ) : (
        <span
          aria-label={t("marked_unread")}
          className="bg-primary m-1.5 size-2.5 rounded-full"
          role="img"
        />
      )}
    </span>
  );
};

/** One conversation in the list: a link to its page that `onOpen` can answer instead. */
export const InboxRow = ({
  conversation,
  isActive,
  onOpen,
  people,
  presence,
  viewerId,
}: {
  conversation: ConversationSummary;
  /** It is the conversation open beside the list. */
  isActive: boolean;
  onOpen?: (conversationId: number) => void;
  people: ChatPeople;
  presence?: UserPresence;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.row");
  const { nameOf } = useConversationLabels();
  const listTime = useListTime();
  const [isMenuOpen, setMenuOpen] = React.useState(false);
  const name = nameOf(conversation, people);
  const unread = isUnread(conversation);

  const title = (
    <span
      className={cn(
        "min-w-0 truncate text-sm leading-5",
        unread ? "font-semibold" : "font-medium",
      )}
    >
      {name}
    </span>
  );
  const flags = (
    <>
      {conversation.viewer.isPinned ? (
        <PushPinIcon
          aria-label={t("pinned")}
          className="text-muted-foreground size-3.5 shrink-0"
          role="img"
          weight="duotone"
        />
      ) : null}
      {conversation.viewer.notificationMode === "none" ? (
        <BellSlashIcon
          aria-label={t("muted")}
          className="text-muted-foreground size-3.5 shrink-0"
          role="img"
          weight="duotone"
        />
      ) : null}
    </>
  );
  const time = (
    <time
      className={cn(
        // The menu button takes this place while a mouse is over the row.
        "ms-auto shrink-0 text-xs tabular-nums transition-opacity duration-150",
        "pointer-fine:group-focus-within/row:opacity-0 pointer-fine:group-hover/row:opacity-0",
        isMenuOpen && "pointer-fine:opacity-0",
        unread ? "text-foreground" : "text-muted-foreground",
      )}
      dateTime={conversation.lastMessageAt}
    >
      {listTime(conversation.lastMessageAt)}
    </time>
  );
  const preview = (
    <Preview conversation={conversation} people={people} viewerId={viewerId} />
  );

  return (
    <div className="group/row relative">
      <HrefLink
        aria-current={isActive ? "true" : undefined}
        className={cn(
          "hover:bg-accent focus-visible:outline-ring flex w-full min-w-0 items-center rounded-md px-2 text-start transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2",
          // The router marks the open page's own link with `page`.
          "aria-[current=page]:bg-accent aria-[current=true]:bg-accent gap-3 py-2 pointer-coarse:min-h-14 pointer-coarse:pe-12",
        )}
        href={`/chats/${conversation.id}`}
        onClick={event => {
          if (!onOpen || !isPlainClick(event)) return;
          event.preventDefault();
          onOpen(conversation.id);
        }}
        preload={false}
      >
        <ConversationAvatar
          conversation={conversation}
          people={people}
          presence={presence}
          size={AVATAR_SIZE}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            {title}
            {flags}
            {time}
          </span>
          <span className="flex min-h-5 min-w-0 items-center gap-2">
            {preview}
            <UnreadMark conversation={conversation} />
          </span>
        </span>
      </HrefLink>

      <DropdownMenu onOpenChange={setMenuOpen} open={isMenuOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("actions", { name })}
              className={cn(
                "absolute end-1.5 top-1.5 opacity-0 transition-opacity duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 aria-expanded:opacity-100",
                "pointer-coarse:end-0.5 pointer-coarse:top-1/2 pointer-coarse:size-11 pointer-coarse:-translate-y-1/2 pointer-coarse:opacity-100",
              )}
              size="icon-xs"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <ConversationMenuItems
            conversation={conversation}
            name={name}
            viewerId={viewerId}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
