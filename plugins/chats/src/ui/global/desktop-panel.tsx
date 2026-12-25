import {
  DotsThreeIcon,
  PushPinIcon,
  PushPinSlashIcon,
  SidebarSimpleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChatsPreferences } from "@/contract/settings";

import { setPanelState } from "@/client/panel-store";
import { useSavePreferences } from "@/ui/settings/use-preferences";

import { GlobalChat } from "./global-chat";
import { ResizeHandle } from "./resize-handle";
import { ROOM_TO_PIN, useMedia } from "./use-media";

const SAVE_DELAY_MS = 400;

/** Saves the last of several quick changes once they pause, or when the panel goes away. */
const useDelayedSave = (onSave: (width: number) => void) => {
  const pending = React.useRef<null | { timer: number; width: number }>(null);
  const latest = React.useRef(onSave);
  React.useEffect(() => {
    latest.current = onSave;
  });

  const flush = React.useCallback(() => {
    if (!pending.current) return;
    const { timer, width } = pending.current;
    window.clearTimeout(timer);
    pending.current = null;
    latest.current(width);
  }, []);
  React.useEffect(() => flush, [flush]);

  return React.useCallback(
    (width: number) => {
      window.clearTimeout(pending.current?.timer);
      pending.current = {
        timer: window.setTimeout(flush, SAVE_DELAY_MS),
        width,
      };
    },
    [flush],
  );
};

/** Makes the page end where a pinned panel starts, instead of under it. */
const useReservedSpace = (side: "left" | "right", width: number) => {
  React.useLayoutEffect(() => {
    if (width === 0) return;
    const property = side === "left" ? "padding-left" : "padding-right";
    const before = document.body.style.getPropertyValue(property);
    document.body.style.setProperty(property, `${width}px`);

    return () => {
      document.body.style.setProperty(property, before);
    };
  }, [side, width]);
};

/** Where the site's sticky header ends, so a panel over the page leaves its buttons free. */
const useHeaderEnd = (): number => {
  const [end, setEnd] = React.useState(0);
  React.useLayoutEffect(() => {
    const measure = () => {
      const header = document.querySelector('[data-slot="site-header"]');
      setEnd(
        Math.max(0, Math.round(header?.getBoundingClientRect().bottom ?? 0)),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });

    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, []);

  return end;
};

/**
 * The global chat at a side of the window. Pinned, the page makes room for it;
 * otherwise it lies over the page under the site's header without blocking it,
 * and Escape closes it.
 */
export const DesktopPanel = ({
  autoFocus,
  onClose,
  preferences,
}: {
  autoFocus: boolean;
  onClose: () => void;
  preferences: Pick<
    ChatsPreferences,
    "panelPinned" | "panelSide" | "panelWidth"
  >;
}) => {
  const t = useTranslations("@vitnode/chats.global");
  const { save } = useSavePreferences();
  const { panelPinned, panelSide: side, panelWidth } = preferences;
  const [draftWidth, setDraftWidth] = React.useState<null | number>(null);
  const width = draftWidth ?? panelWidth;
  const hasRoom = useMedia(ROOM_TO_PIN);
  const isPinned = panelPinned && hasRoom;
  const saveWidth = useDelayedSave((next: number) => {
    save({ panelWidth: next });
    setDraftWidth(null);
  });

  const headerEnd = useHeaderEnd();

  useReservedSpace(side, isPinned ? width : 0);
  React.useEffect(() => {
    setPanelState({ isPinned, side, width });
  }, [isPinned, side, width]);

  const toggleSide = () => {
    save({ panelSide: side === "left" ? "right" : "left" });
  };

  return (
    <aside
      aria-label={t("title")}
      className={cn(
        "bg-background fixed inset-y-0 z-30 flex max-w-[calc(100vw-3rem)] flex-col",
        side === "left" ? "left-0 border-r" : "right-0 border-l",
        !isPinned &&
          "motion-safe:animate-in motion-safe:fade-in-0 border-t shadow-lg transition-none duration-200",
        !isPinned &&
          (side === "left"
            ? "motion-safe:slide-in-from-left-4 rounded-tr-xl"
            : "motion-safe:slide-in-from-right-4 rounded-tl-xl"),
      )}
      data-page-chrome="chats-global-panel"
      onKeyDown={event => {
        // A menu or composer that used the key has already stopped it.
        if (event.key !== "Escape" || event.defaultPrevented || isPinned) {
          return;
        }
        onClose();
      }}
      style={{ top: isPinned ? 0 : headerEnd, width }}
    >
      <ResizeHandle
        onCommit={saveWidth}
        onResize={setDraftWidth}
        side={side}
        width={width}
      />
      <GlobalChat
        autoFocus={autoFocus}
        controls={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={t("options")}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <DotsThreeIcon aria-hidden="true" weight="bold" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {hasRoom ? (
                  <DropdownMenuItem
                    onClick={() => {
                      save({ panelPinned: !panelPinned });
                    }}
                  >
                    {panelPinned ? (
                      <PushPinSlashIcon aria-hidden="true" weight="duotone" />
                    ) : (
                      <PushPinIcon aria-hidden="true" weight="duotone" />
                    )}
                    {t(panelPinned ? "unpin" : "pin")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={toggleSide}>
                  <SidebarSimpleIcon aria-hidden="true" weight="duotone" />
                  {t(side === "left" ? "move_right" : "move_left")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <TooltipWithContent text={t("close")}>
              <Button
                aria-label={t("close")}
                onClick={onClose}
                size="icon-sm"
                variant="ghost"
              >
                <XIcon aria-hidden="true" />
              </Button>
            </TooltipWithContent>
          </>
        }
        surface="panel"
      />
    </aside>
  );
};
