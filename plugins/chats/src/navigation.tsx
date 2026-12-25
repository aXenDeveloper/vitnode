import type {
  NavItemActionStatus,
  NavItemPanelProps,
} from "@vitnode/core/lib/nav-items";

import { ChatCircleTextIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { defineNavItem } from "@vitnode/core/lib/nav-items";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";
import { useLocale } from "use-intl";

import { isGone } from "@/client/api";
import { badgeQueryOptions, useViewerProfile } from "@/client/queries";
import { bindViewer, useViewerId } from "@/client/viewer";

import { INBOX_NAMESPACES } from "./ui/inbox/namespaces";
import { loadPanel, preparePanel } from "./ui/inbox/panel-loader";

/**
 * Hidden for guests and members who may not use chats; otherwise how many
 * private conversations have unread messages that are not muted.
 */
const useMessagesStatus = (): NavItemActionStatus | null => {
  const { data: session } = useSessionQuery();
  const viewerId = session?.user?.id ?? null;
  const profile = useViewerProfile().data;
  const { data, error } = useQuery({
    ...badgeQueryOptions(viewerId ?? 0),
    enabled: viewerId !== null,
  });
  const isKnown = session !== undefined;

  // The item is on every public page, so what a member leaves behind is cleared
  // as soon as someone else, or nobody, is signed in.
  React.useLayoutEffect(() => {
    if (isKnown) bindViewer(viewerId);
  }, [isKnown, viewerId]);

  if (viewerId === null || profile?.limits.canUse === false || isGone(error)) {
    return null;
  }

  return { count: data?.unread ?? 0 };
};

const usePrepareMessages = () => {
  const queryClient = useQueryClient();
  const locale = useLocale();
  const viewerId = useViewerId();

  return React.useCallback(() => {
    if (viewerId === null) return;
    void preparePanel({ locale, queryClient, viewerId });
  }, [locale, queryClient, viewerId]);
};

const MessagesPanel = (props: NavItemPanelProps) => {
  const { InboxPanel } = React.use(loadPanel());

  return (
    <RouteMessages inherit namespaces={INBOX_NAMESPACES}>
      <InboxPanel {...props} />
    </RouteMessages>
  );
};

/**
 * The Messages item: the member's conversations with an unread badge, in a
 * popover from the header or a sheet from the mobile bottom bar.
 */
export const messagesNavItem = defineNavItem({
  action: {
    panel: MessagesPanel,
    usePrepare: usePrepareMessages,
    useStatus: useMessagesStatus,
  },
  description: "@vitnode/chats.nav.messages_desc",
  icon: ChatCircleTextIcon,
  id: "messages",
  title: "@vitnode/chats.nav.messages",
});
