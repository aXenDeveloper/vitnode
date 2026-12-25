import {
  ArrowLineLeftIcon,
  ArrowLineRightIcon,
  ArrowsOutSimpleIcon,
  DotsThreeIcon,
  MinusIcon,
  UserIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { UserPresenceStatus } from "@vitnode/core/components/user-presence-status";
import { userProfileHref } from "@vitnode/core/components/user-profile-href";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";

import { close, move } from "@/client/dock-store";
import { useTyping } from "@/client/live-store";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";
import { useConversationLabels } from "@/ui/inbox/conversation-label";
import { ConversationMenuItems } from "@/ui/inbox/conversation-menu-items";
import { MuteMenu } from "@/ui/settings/mute-menu";

import type { WindowInfo } from "./use-window-info";

/** An icon button with its name in a tooltip. */
export const IconButton = ({
  children,
  label,
  ...props
}: Omit<
  React.ComponentProps<typeof Button>,
  "aria-label" | "size" | "variant"
> & { label: string }) => (
  <TooltipWithContent text={label}>
    <Button aria-label={label} size="icon-sm" variant="ghost" {...props}>
      {children}
    </Button>
  </TooltipWithContent>
);

const Status = ({ info }: { info: WindowInfo }) => {
  const t = useTranslations("@vitnode/chats");
  const { personName } = useConversationLabels();
  const { conversation, people, presence } = info;
  const typing = useTyping(conversation?.id ?? 0);

  if (typing.length > 0) {
    return (
      <span className="text-primary truncate">
        {conversation?.kind === "group"
          ? t("inbox.row.typing_names", {
              count: typing.length,
              name: personName(typing[0], people),
            })
          : t("inbox.row.typing")}
      </span>
    );
  }
  if (conversation?.kind === "group") {
    return (
      <span className="truncate tabular-nums">
        {t("dock.members", { count: conversation.memberCount })}
      </span>
    );
  }

  return presence && presence.status !== "hidden" ? (
    <span className="truncate">
      <UserPresenceStatus
        className="inline text-xs [&_[data-slot=presence-dot]]:me-1.5 [&_[data-slot=presence-dot]]:inline-block [&_[data-slot=presence-dot]]:size-2"
        presence={presence}
        variant="full"
      />
    </span>
  ) : null;
};

/** Who the window is with, and what they are doing. Opens the conversation's page. */
export const WindowTitle = ({
  className,
  info,
  size = 32,
  withStatus = true,
}: {
  className?: string;
  info: WindowInfo;
  size?: number;
  withStatus?: boolean;
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const { avatar, conversation, name, people } = info;
  const content = (
    <>
      <ConversationAvatar conversation={avatar} people={people} size={size} />
      <span className="flex min-w-0 flex-1 flex-col text-start">
        <span className="truncate text-sm leading-5 font-semibold">{name}</span>
        {withStatus ? (
          <span className="text-muted-foreground flex min-w-0 text-xs leading-4">
            <Status info={info} />
          </span>
        ) : null}
      </span>
    </>
  );
  const row = cn("flex min-w-0 flex-1 items-center gap-2.5", className);

  return conversation ? (
    <TooltipWithContent text={t("expand")}>
      <HrefLink
        className={cn(
          row,
          "hover:bg-accent focus-visible:outline-ring -m-1 rounded-md p-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2",
        )}
        draggable={false}
        href={`/chats/${conversation.id}`}
        preload={false}
      >
        {content}
      </HrefLink>
    </TooltipWithContent>
  ) : (
    <div className={row}>{content}</div>
  );
};

/** Everything about a window that needs no button of its own. */
const WindowMenu = ({
  canMoveEnd,
  canMoveStart,
  info,
  viewerId,
  window: { key },
}: {
  canMoveEnd: boolean;
  canMoveStart: boolean;
  info: WindowInfo;
  viewerId: number;
  window: DockWindow;
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const { conversation, name, people } = info;
  const peer = people[info.avatar.peerId ?? 0];

  return (
    <DropdownMenu>
      <TooltipWithContent text={t("more")}>
        <DropdownMenuTrigger
          render={
            <Button aria-label={t("more")} size="icon-sm" variant="ghost" />
          }
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </DropdownMenuTrigger>
      </TooltipWithContent>
      <DropdownMenuContent align="end" className="w-56">
        {conversation ? (
          <DropdownMenuItem
            render={<HrefLink href={`/chats/${conversation.id}`} />}
          >
            {conversation.kind === "group" ? (
              <UsersThreeIcon aria-hidden="true" weight="duotone" />
            ) : (
              <ArrowsOutSimpleIcon aria-hidden="true" />
            )}
            {conversation.kind === "group" ? t("group") : t("expand")}
          </DropdownMenuItem>
        ) : null}
        {peer ? (
          <DropdownMenuItem
            render={<HrefLink href={userProfileHref(peer.nameCode)} />}
          >
            <UserIcon aria-hidden="true" weight="duotone" />
            {t("profile")}
          </DropdownMenuItem>
        ) : null}
        {canMoveStart ? (
          <DropdownMenuItem onClick={() => move(key, 1)}>
            <ArrowLineLeftIcon aria-hidden="true" />
            {t("move_start")}
          </DropdownMenuItem>
        ) : null}
        {canMoveEnd ? (
          <DropdownMenuItem onClick={() => move(key, -1)}>
            <ArrowLineRightIcon aria-hidden="true" />
            {t("move_end")}
          </DropdownMenuItem>
        ) : null}
        {conversation ? (
          <>
            <DropdownMenuSeparator />
            <ConversationMenuItems
              conversation={conversation}
              name={name}
              onArchived={() => close(key)}
              viewerId={viewerId}
            />
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** The buttons at the end of a window's header. */
export const WindowActions = ({
  canMoveEnd = false,
  canMoveStart = false,
  info,
  onClose,
  onMinimize,
  viewerId,
  window,
}: {
  canMoveEnd?: boolean;
  canMoveStart?: boolean;
  info: WindowInfo;
  /** Left out where another control already leaves the thread. */
  onClose?: () => void;
  onMinimize?: () => void;
  viewerId: number;
  window: DockWindow;
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const { conversation, isGone } = info;
  const hasMenu =
    !isGone && (conversation !== undefined || canMoveEnd || canMoveStart);

  return (
    <div className="flex shrink-0 items-center pointer-coarse:gap-2">
      {conversation && !isGone ? (
        <MuteMenu conversation={conversation} />
      ) : null}
      {hasMenu ? (
        <WindowMenu
          canMoveEnd={canMoveEnd}
          canMoveStart={canMoveStart}
          info={info}
          viewerId={viewerId}
          window={window}
        />
      ) : null}
      {onMinimize ? (
        <IconButton label={t("minimize")} onClick={onMinimize}>
          <MinusIcon aria-hidden="true" />
        </IconButton>
      ) : null}
      {onClose ? (
        <IconButton label={t("close")} onClick={onClose}>
          <XIcon aria-hidden="true" />
        </IconButton>
      ) : null}
    </div>
  );
};
