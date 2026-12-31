import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemActionStatus, NavItemPanelProps } from "@/lib/nav-items";

import { defineNavItem } from "@/lib/nav-items";
import { trackPromise } from "@/lib/track-promise";
import { NavActionHeaderButton } from "@/views/layouts/theme/header/nav-action";
import { RingingBellIcon } from "@/views/layouts/theme/header/ringing-icon";
import { useNotificationState } from "@/views/notifications/notification-state-store";

import { useSessionQuery } from "../auth/session-query";

const importPanel = async () => await import("./bell");

let loading:
  | React.ReactPromise<Awaited<ReturnType<typeof importPanel>>>
  | undefined;

// Not `async`: `React.use` needs the same promise on every call.
// oxlint-disable-next-line typescript/promise-function-async
const loadPanel = () => (loading ??= trackPromise(importPanel()));

const preparePanel = () => {
  loadPanel().then(undefined, () => {
    // A failed chunk load may succeed on the next try.
    loading = undefined;
  });
};

const usePreparePanel = () => preparePanel;

/** The inbox, at its full height from the first frame once prepared. */
const NotificationsPanel = (props: NavItemPanelProps) => {
  const { default: Panel } = React.use(loadPanel());

  return <Panel {...props} />;
};

/**
 * The notifications item's status: hidden for guests, otherwise the unread
 * count, live as notifications arrive and are read.
 */
const useNotificationsNavStatus = (): NavItemActionStatus | null => {
  const t = useTranslations("core.global.notifications");
  const { data: session } = useSessionQuery();
  const user = session?.user;
  const state = useNotificationState(user?.id ?? 0);
  if (!user) return null;
  const unread = (state ?? user.notifications).unread;

  return {
    count: unread,
    label:
      unread > 0 ? t("bell_label_unread", { count: unread }) : t("bell_label"),
  };
};

/**
 * Core's notifications action: a bell with the unread count that opens the
 * inbox, in a popover from the header or a drawer from the mobile bottom bar.
 * Hidden for guests. Core shows it in the header on every public page, and
 * administrators can add it to the bottom bar in AdminCP → System → Navigation.
 */
export const notificationsNavItem = defineNavItem({
  description: "core.global.nav_items.notifications_desc",
  id: "notifications",
  title: "core.global.nav_items.notifications",
  icon: RingingBellIcon,
  action: {
    panel: NotificationsPanel,
    usePrepare: usePreparePanel,
    useStatus: useNotificationsNavStatus,
  },
});

/** The header's notifications bell and popover. Renders nothing for guests. */
export const NotificationsBell = () => {
  const t = useTranslations("core.global.notifications");

  return (
    <NavActionHeaderButton
      item={{
        action: notificationsNavItem.action,
        icon: notificationsNavItem.icon,
        id: notificationsNavItem.id,
        label: t("title"),
      }}
    />
  );
};
