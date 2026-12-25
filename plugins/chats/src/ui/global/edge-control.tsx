import { ChatsCircleIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { PanelSide } from "@/contract/values";

import { badgeQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

/**
 * A small tab on the edge of the window that opens the global chat. Counts only
 * mentions: the chat is muted by default, so its other messages stay quiet. It
 * sits above the dock and, on phones, clear of the bottom bar.
 */
export const EdgeControl = ({
  onOpen,
  side,
}: {
  onOpen: () => void;
  side: PanelSide;
}) => {
  const t = useTranslations("@vitnode/chats.global");
  const viewerId = useViewerId() ?? 0;
  const mentions =
    useQuery(badgeQueryOptions(viewerId)).data?.global.mentions ?? 0;
  const label =
    mentions > 0 ? t("open_unread", { count: mentions }) : t("open");

  return (
    <TooltipWithContent
      side={side === "left" ? "right" : "left"}
      text={t("open")}
    >
      <button
        aria-haspopup="dialog"
        aria-label={label}
        className={cn(
          "bg-card text-muted-foreground hover:text-foreground focus-visible:outline-ring shadow-raised fixed z-20 flex h-11 w-9 touch-manipulation items-center justify-center border transition-colors duration-150 before:absolute before:-inset-y-1 before:w-11 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none",
          "max-sm:bottom-[calc(var(--mobile-nav-offset,0px)+max(6rem,env(safe-area-inset-bottom)))] sm:top-[28dvh]",
          side === "left"
            ? "left-0 rounded-e-lg border-s-0 before:left-0"
            : "right-0 rounded-s-lg border-e-0 before:right-0",
        )}
        data-page-chrome="chats-global-edge"
        onClick={onOpen}
        type="button"
      >
        <ChatsCircleIcon
          aria-hidden="true"
          className="size-5"
          weight="duotone"
        />
        {mentions > 0 ? (
          <Badge
            aria-hidden="true"
            className={cn(
              "absolute -top-2",
              side === "left" ? "-right-2" : "-left-2",
            )}
            count={mentions}
            variant="destructive"
          />
        ) : null}
      </button>
    </TooltipWithContent>
  );
};
