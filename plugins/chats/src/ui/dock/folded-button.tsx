import { XIcon } from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";

import { restore } from "@/client/dock-store";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";

import { useWindowInfo } from "./use-window-info";
import { preloadThread } from "./window-body";
import { closeWindow, foldedProps } from "./window-frame";

/** A folded conversation: its picture with the unread count. Opens the window again. */
export const FoldedButton = ({
  viewerId,
  window: item,
}: {
  viewerId: number;
  window: DockWindow;
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const info = useWindowInfo(item, viewerId);
  const { name, unread } = info;

  return (
    <div className="group/folded relative size-12">
      <TooltipWithContent side="left" text={name}>
        <button
          {...foldedProps(item.key)}
          aria-label={
            unread > 0
              ? t("restore_unread", { count: unread, name })
              : t("restore", { name })
          }
          className="ease-fluid focus-visible:outline-ring bg-popover size-12 cursor-pointer touch-manipulation rounded-full shadow-lg transition-[scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:hover:scale-105 motion-safe:active:scale-96"
          onClick={() => restore(item.key)}
          onFocus={preloadThread}
          onPointerEnter={preloadThread}
          type="button"
        >
          <ConversationAvatar
            conversation={info.avatar}
            people={info.people}
            presence={info.presence}
            size={48}
          />
        </button>
      </TooltipWithContent>
      {unread > 0 ? (
        <Badge
          aria-hidden="true"
          className="ring-background pointer-events-none absolute -end-1 -top-1 ring-2"
          count={unread}
          variant={info.isMuted ? "secondary" : "default"}
        />
      ) : null}
      {/* On touch the window's own button closes it: this one is too close to miss. */}
      <button
        aria-label={`${t("close")}: ${name}`}
        className={cn(
          "bg-popover text-muted-foreground hover:text-foreground ring-border focus-visible:outline-ring absolute -start-1 -top-1 flex size-5 cursor-pointer items-center justify-center rounded-full opacity-0 shadow-xs ring-1 transition-opacity duration-150 before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:hidden",
          "group-focus-within/folded:opacity-100 group-hover/folded:opacity-100",
        )}
        onClick={() => closeWindow(item.key)}
        type="button"
      >
        <XIcon aria-hidden="true" className="size-3" />
      </button>
    </div>
  );
};
