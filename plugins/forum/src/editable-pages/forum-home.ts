import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of the forum home may hold. */
const ZONE_MAX_WIDGETS = 10;

export const FORUM_HOME_ZONE_IDS = {
  /** Under the title, above the sort tabs: announcements, rules, a hero. */
  header: "header",
  /** Full-width row below the feed and directory. */
  footer: "footer",
  /** Above the forum list, or on the Forums tab on phones. */
  sidebarTop: "sidebar-top",
  /** Below the forum list, or on the Forums tab on phones. */
  sidebarBottom: "sidebar-bottom",
} as const;

/**
 * The forum home, `/forum`, as an editable page: moderators with
 * **Edit forum page widgets** arrange its zones on the page itself. Every
 * zone takes any installed widget and starts empty. Imported by the API (to
 * store and check layouts) and by the page (to render them).
 */
export const forumHomePage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "forum:home",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [FORUM_HOME_ZONE_IDS.footer]: { max: ZONE_MAX_WIDGETS },
    [FORUM_HOME_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [FORUM_HOME_ZONE_IDS.sidebarTop]: { max: ZONE_MAX_WIDGETS },
    [FORUM_HOME_ZONE_IDS.sidebarBottom]: { max: ZONE_MAX_WIDGETS },
  },
});
