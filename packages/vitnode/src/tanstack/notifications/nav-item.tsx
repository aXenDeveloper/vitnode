import { useTranslations } from "use-intl";

import type { NavItemActionStatus } from "@/lib/nav-items";

import { lazyDrawer } from "@/components/lazy-drawer";
import { defineNavItem } from "@/lib/nav-items";
import { NavActionHeaderButton } from "@/views/layouts/theme/header/nav-action";
import { RingingBellIcon } from "@/views/layouts/theme/header/ringing-icon";
import { useNotificationState } from "@/views/notifications/notification-state-store";
import { NotificationsPanelPending } from "@/views/notifications/notifications-panel-frame";

import { useSessionQuery } from "../auth/session-query";

const { Drawer: NotificationsPanel, prepare: preparePanel } = lazyDrawer(
  async () => (await import("./bell")).default,
  NotificationsPanelPending,
);

const useNotificationsPrepare = () => preparePanel;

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
    usePrepare: useNotificationsPrepare,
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
