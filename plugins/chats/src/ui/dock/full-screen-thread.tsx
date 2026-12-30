import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { useBlocker } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import type { DockOrigin, DockWindow } from "@/client/dock-store";

import { close, minimizeAll } from "@/client/dock-store";
import { setInboxSheetOpen } from "@/ui/inbox/inbox-view";

import type { DockLayoutProps } from "./layout";

import { useInertPage, useScrollLock, useVisualViewport } from "./use-viewport";
import { useWindowInfo } from "./use-window-info";
import { WindowBody } from "./window-body";
import { foldWindow, WindowFrame } from "./window-frame";
import { IconButton, WindowActions, WindowTitle } from "./window-parts";

/**
 * A thread over the whole phone. Back returns to where it was opened from: the
 * Messages sheet or the page. Minimizing keeps its picture on the page instead.
 */
export const FullScreenThread = ({
  onConversation,
  origin,
  viewerId,
  window: item,
}: Pick<DockLayoutProps, "onConversation" | "viewerId"> & {
  origin: DockOrigin;
  window: DockWindow;
}) => {
  const t = useTranslations("@vitnode/chats.dock");
  const info = useWindowInfo(item, viewerId);
  const fit = useVisualViewport();
  const frame = React.useRef<HTMLDivElement>(null);
  useScrollLock();
  useInertPage(frame);

  // The page behind is covered, so the focus must not stay there. The composer
  // is left alone: focusing it would open the keyboard over the messages.
  React.useEffect(() => {
    frame.current
      ?.querySelector<HTMLElement>("[data-chats-window]")
      ?.focus({ preventScroll: true });
  }, []);

  const leave = (): void => {
    close(item.key);
    // Another conversation left open must not take its place.
    minimizeAll();
    if (origin === "inbox") setInboxSheetOpen(true);
  };

  // The phone's own back gesture closes the thread, like every full screen does.
  useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: ({ action }) => {
      if (action !== "BACK") return false;
      leave();

      return true;
    },
  });

  return (
    <div
      className="bg-popover fixed inset-x-0 top-0 z-40 h-dvh"
      data-page-chrome="chats-thread"
      ref={node => {
        frame.current = node;

        return fit(node);
      }}
    >
      <WindowFrame
        className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        info={info}
        window={item}
      >
        <header className="bg-muted/60 flex shrink-0 items-center gap-2 border-b p-1.5 pe-2">
          <IconButton
            className="size-11"
            label={origin === "inbox" ? t("back_messages") : t("back_page")}
            onClick={leave}
          >
            <ArrowLeftIcon
              aria-hidden="true"
              className="size-5 rtl:rotate-180"
            />
          </IconButton>
          <WindowTitle info={info} size={36} />
          <WindowActions
            info={info}
            onMinimize={() => foldWindow(item.key)}
            viewerId={viewerId}
            window={item}
          />
        </header>
        <WindowBody
          autoFocus={false}
          isGone={info.isGone}
          onClose={leave}
          onConversation={id => onConversation(item.key, id)}
          viewerId={viewerId}
          window={item}
        />
      </WindowFrame>
    </div>
  );
};
