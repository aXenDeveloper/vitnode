import { useTranslations } from "use-intl";

import { defineNavItem } from "@/lib/nav-items";
import { NavActionHeaderButton } from "@/views/layouts/theme/header/nav-action";
import { RingingBellIcon } from "@/views/layouts/theme/header/ringing-icon";

import { NotificationsNavPanel, useNotificationsNavStatus } from "./bell";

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
    panel: NotificationsNavPanel,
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
