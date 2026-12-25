import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";

import { useReorderMotion } from "../use-reorder-motion";
import { FoldedButton } from "./folded-button";
import { useWindowHeight } from "./use-viewport";

const ITEM_HEIGHT = 56;
/** Room the header and the page keep above the rail. */
const RESERVED = 200;
const MAX_ON_DESKTOP = 6;

/**
 * The folded conversations, upwards from the corner. What does not fit waits
 * behind a "+3"; a phone shows one and keeps the page free.
 */
export const Rail = ({
  isFullScreen,
  viewerId,
  windows,
}: {
  isFullScreen: boolean;
  viewerId: number;
  windows: readonly DockWindow[];
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const height = useWindowHeight();
  const [isExpanded, setIsExpanded] = React.useState(false);
  const fitting = Math.max(1, Math.floor((height - RESERVED) / ITEM_HEIGHT));
  const limit = isFullScreen ? 1 : Math.min(MAX_ON_DESKTOP, fitting);
  const hidden = Math.max(0, windows.length - limit);
  const isOpen = isExpanded && hidden > 0;
  const visible = isOpen ? windows : windows.slice(0, limit);
  const list = useReorderMotion<HTMLUListElement>(
    visible.map(item => item.key).join(","),
  );
  if (windows.length === 0) return null;
  const label = isOpen ? t("show_less") : t("show_more", { count: hidden });

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-2">
      {hidden > 0 ? (
        <TooltipWithContent side="left" text={label}>
          <button
            aria-expanded={isOpen}
            aria-label={label}
            className="bg-popover text-muted-foreground hover:text-foreground ring-border focus-visible:outline-ring relative flex h-7 min-w-10 cursor-pointer touch-manipulation items-center justify-center rounded-full px-2.5 text-xs font-medium tabular-nums shadow-md ring-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-top-4 pointer-coarse:after:-bottom-0.5"
            onClick={() => setIsExpanded(!isOpen)}
            type="button"
          >
            {isOpen ? (
              <CaretDownIcon aria-hidden="true" className="size-4" />
            ) : (
              `+${hidden}`
            )}
          </button>
        </TooltipWithContent>
      ) : null}
      <ul
        aria-label={t("label")}
        className={cn(
          "relative flex flex-col-reverse gap-2",
          // Badges and focus rings reach past the pictures; a scroller clips them.
          isOpen &&
            "no-scrollbar -m-2 max-h-[calc(100dvh-14rem)] overflow-y-auto overscroll-contain p-2",
        )}
        ref={list}
      >
        {visible.map(item => (
          <li data-reorder={item.key} key={item.key}>
            <FoldedButton viewerId={viewerId} window={item} />
          </li>
        ))}
      </ul>
    </div>
  );
};
