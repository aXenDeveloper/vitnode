import type { LayoutOverlayProps } from "@vitnode/core/lib/plugin";

import { CatchBoundary, useLocation } from "@tanstack/react-router";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { useHrefNavigate } from "@vitnode/core/tanstack/link";
import React from "react";

import {
  setCreateGroupOpen,
  useIsCreateGroupOpen,
} from "@/client/compose-store";
import { interceptOpen, minimizeAll, useDock } from "@/client/dock-store";
import { useChatsLive } from "@/client/live";
import { bindViewer, useIsBound } from "@/client/viewer";

import { useInboxView } from "../inbox/inbox-view";
import { useNotifier } from "../toast/use-notifier";
import { DOCK_NAMESPACES } from "./namespaces";

const Dock = React.lazy(async () => await import("./dock"));
const InboxSheet = React.lazy(async () => await import("../inbox/inbox-sheet"));
const CreateGroup = React.lazy(
  async () => await import("../group/create-group"),
);
const GlobalPanel = React.lazy(
  async () => await import("../global/global-panel"),
);
const ShareHost = React.lazy(async () => await import("@/share/share-host"));

const CREATE_GROUP_MESSAGES = ["@vitnode/chats.group", "@vitnode/chats.errors"];

const isChatsPath = (pathname: string): boolean =>
  pathname === "/chats" || pathname.startsWith("/chats/");

/** One part of the overlay: loads by itself, and failing takes no other part with it. */
const Part = ({
  children,
  messages,
  resetKey,
}: {
  children: React.ReactNode;
  messages?: readonly string[];
  resetKey: string;
}) => (
  <CatchBoundary errorComponent={() => null} getResetKey={() => resetKey}>
    <React.Suspense fallback={null}>
      {messages ? (
        <RouteMessages inherit namespaces={messages}>
          {children}
        </RouteMessages>
      ) : (
        children
      )}
    </React.Suspense>
  </CatchBoundary>
);

/** Keeps a lazy part mounted once it was needed, so it can animate out. */
const useWasTrue = (value: boolean): boolean => {
  const [was, setWas] = React.useState(value);
  if (value && !was) setWas(true);

  return was || value;
};

const Shell = ({ viewerId }: { viewerId: number }) => {
  const pathname = useLocation({ select: location => location.pathname });
  const navigate = useHrefNavigate();
  const isChatsPage = isChatsPath(pathname);
  const hasWindows = useDock().windows.length > 0;
  const isCreatingGroup = useIsCreateGroupOpen();
  const hasSheet = useWasTrue(useInboxView().isSheetOpen);
  const hasCreateGroup = useWasTrue(isCreatingGroup);
  useChatsLive({ onIncoming: useNotifier(viewerId), viewerId });

  // On the chats pages a conversation opens as the page itself. Only a member
  // without one gets a window, until the first message creates it.
  React.useEffect(() => {
    if (!isChatsPage) return;

    return interceptOpen(({ conversationId }) => {
      if (conversationId === null) return false;
      minimizeAll();
      void navigate(`/chats/${conversationId}`);

      return true;
    });
  }, [isChatsPage, navigate]);

  return (
    <>
      {hasWindows ? (
        <Part messages={DOCK_NAMESPACES} resetKey={pathname}>
          <Dock
            isChatsPage={isChatsPage}
            pathname={pathname}
            viewerId={viewerId}
          />
        </Part>
      ) : null}
      {hasSheet ? (
        <Part resetKey={pathname}>
          <InboxSheet />
        </Part>
      ) : null}
      {hasCreateGroup ? (
        <Part messages={CREATE_GROUP_MESSAGES} resetKey={pathname}>
          <CreateGroup
            onOpenChange={setCreateGroupOpen}
            open={isCreatingGroup}
          />
        </Part>
      ) : null}
      <Part resetKey={pathname}>
        <GlobalPanel />
      </Part>
      <Part resetKey={pathname}>
        <ShareHost />
      </Part>
    </>
  );
};

/**
 * Chats on every public page: the live connection, the dock, alerts, the global
 * chat's panel and the share dialog. Renders for a member only after everything
 * the previous one left in this tab is gone.
 */
const ChatsOverlay = ({ viewerId }: LayoutOverlayProps) => {
  const isBound = useIsBound(viewerId ?? 0);
  React.useLayoutEffect(() => {
    if (viewerId !== null) bindViewer(viewerId);
  }, [viewerId]);

  return viewerId !== null && isBound ? <Shell viewerId={viewerId} /> : null;
};

export default ChatsOverlay;
