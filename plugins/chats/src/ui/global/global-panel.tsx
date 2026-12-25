import { XIcon } from "@phosphor-icons/react/ssr";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "use-intl";

import { usePanelState } from "@/client/panel-store";
import { useViewerProfile } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { EdgeControl } from "./edge-control";
import { GLOBAL_CHAT_NAMESPACES } from "./namespaces";
import { restorePanel, setPanelOpen, useIsPanelRestored } from "./open-state";
import { ROOM_TO_PIN, useMedia } from "./use-media";

const DesktopPanel = React.lazy(async () => {
  const { DesktopPanel: Panel } = await import("./desktop-panel");

  return { default: Panel };
});
const GlobalChat = React.lazy(async () => {
  const { GlobalChat: Chat } = await import("./global-chat");

  return { default: Chat };
});

/** What the open panel renders with, beside the overlay's own `global` messages. */
const Loaded = ({ children }: { children: React.ReactNode }) => (
  <React.Suspense fallback={null}>
    <RouteMessages inherit namespaces={GLOBAL_CHAT_NAMESPACES}>
      {children}
    </RouteMessages>
  </React.Suspense>
);

/**
 * The global chat's edge control and panel, mounted once by the chats overlay.
 * Anything may open it with `setPanelState({ isOpen: true })`. Nothing of the
 * chat is loaded or followed until it is open.
 */
const GlobalPanel = () => {
  const t = useTranslations("@vitnode/chats.global");
  const viewerId = useViewerId() ?? 0;
  const profile = useViewerProfile().data;
  const { isOpen } = usePanelState();
  const isMobile = useIsMobile();
  // Below this the control would cover the conversation's messages there.
  const hasEdgeRoom = useMedia("(min-width: 90rem)");
  const hasRoomToPin = useMedia(ROOM_TO_PIN);
  const isOnChatsPage = useLocation({
    select: location => /^\/chats(?:\/|$)/.test(location.pathname),
  });
  // Restoring it after a refresh is not the member opening it: leave their focus alone.
  const isRestored = useIsPanelRestored();
  const isAvailable = Boolean(
    profile?.settings.globalEnabled &&
    profile.limits.canUse &&
    profile.limits.canReadGlobal,
  );

  React.useEffect(() => {
    if (isAvailable && !isMobile) restorePanel(viewerId);
  }, [isAvailable, isMobile, viewerId]);
  React.useEffect(() => {
    if (isOpen && !isRestored) setPanelOpen(viewerId, true);
  }, [isOpen, isRestored, viewerId]);

  const close = () => {
    setPanelOpen(viewerId, false);
  };

  // While open it stays, to say that the chat was turned off meanwhile.
  if (!profile || (!isAvailable && !isOpen)) return null;
  const { panelPinned, panelSide } = profile.preferences;
  // Coming back over the messenger, it would cover what the member came for.
  const isHeldBack =
    isRestored && isOnChatsPage && !(panelPinned && hasRoomToPin);

  return createPortal(
    <>
      {(isOpen && !isHeldBack) || (isOnChatsPage && !hasEdgeRoom) ? null : (
        <EdgeControl
          onOpen={() => {
            setPanelOpen(viewerId, true);
          }}
          side={panelSide}
        />
      )}
      {isMobile ? (
        <Drawer
          onOpenChange={open => {
            if (!open) close();
          }}
          open={isOpen}
        >
          <DrawerContent
            className="data-[swipe-direction=down]:h-[92dvh] data-[swipe-direction=down]:max-h-[92dvh]"
            handle={false}
          >
            <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
            <DrawerDescription className="sr-only">
              {t("desc")}
            </DrawerDescription>
            <div className="min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]">
              <Loaded>
                <GlobalChat
                  controls={
                    <Button
                      aria-label={t("close")}
                      className="size-11"
                      onClick={close}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <XIcon aria-hidden="true" />
                    </Button>
                  }
                  surface="panel"
                />
              </Loaded>
            </div>
          </DrawerContent>
        </Drawer>
      ) : isOpen && !isHeldBack ? (
        <Loaded>
          <DesktopPanel
            autoFocus={!isRestored}
            onClose={close}
            preferences={profile.preferences}
          />
        </Loaded>
      ) : null}
    </>,
    document.body,
  );
};

export default GlobalPanel;
