import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { TooltipProvider } from "@vitnode/core/components/ui/tooltip";
import { useHrefNavigate } from "@vitnode/core/tanstack/link";
import React from "react";
import { createPortal } from "react-dom";

import {
  attachConversation,
  closeConversationWindow,
  close,
  minimizeAll,
  useDock,
} from "@/client/dock-store";
import { usePanelInset, usePanelState } from "@/client/panel-store";

import { DockRow } from "./dock-row";
import { fitWindows } from "./fit-windows";
import { FullScreenThread } from "./full-screen-thread";
import { useIsFullScreen, useWindowWidth } from "./use-viewport";

const EDGE = 16;

/**
 * The conversations the member keeps at hand while they browse. On the chats
 * pages only a message to someone new shows here; the page has the rest.
 */
const Dock = ({
  isChatsPage,
  pathname,
  viewerId,
}: {
  isChatsPage: boolean;
  pathname: string;
  viewerId: number;
}) => {
  const state = useDock();
  const navigate = useHrefNavigate();
  const width = useWindowWidth();
  const inset = usePanelInset();
  const panel = usePanelState();
  const isFullScreen = useIsFullScreen();

  // Following a link out of a full-screen thread shows the page it leads to.
  const lastPathname = React.useRef(pathname);
  React.useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    if (isFullScreen) minimizeAll();
  }, [isFullScreen, pathname]);

  const onConversation = (key: string, conversationId: number): void => {
    if (isChatsPage) {
      close(key);
      closeConversationWindow(conversationId);
      void navigate(`/chats/${conversationId}`);

      return;
    }
    attachConversation(key, conversationId);
  };

  const windows = isChatsPage
    ? state.windows.filter(item => item.memberId !== null && !item.isMinimized)
    : state.windows;
  const covered = panel.isOpen && !isFullScreen ? panel.width : 0;
  const { folded, shown } = fitWindows(
    { activeKey: state.activeKey, windows },
    width - covered,
  );
  const full = isFullScreen
    ? shown.find(item => item.key === state.activeKey)
    : undefined;

  return createPortal(
    <MotionFeatures>
      <TooltipProvider>
        {full ? (
          <FullScreenThread
            key={full.key}
            onConversation={onConversation}
            origin={state.origin}
            viewerId={viewerId}
            window={full}
          />
        ) : (
          <DockRow
            folded={isFullScreen ? windows : folded}
            isFullScreen={isFullScreen}
            onConversation={onConversation}
            right={EDGE + (isFullScreen ? 0 : inset)}
            shown={isFullScreen ? [] : shown}
            viewerId={viewerId}
          />
        )}
      </TooltipProvider>
    </MotionFeatures>,
    document.body,
  );
};

export default Dock;
