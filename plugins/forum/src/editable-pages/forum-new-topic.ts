import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of the Start a topic page may hold. */
const ZONE_MAX_WIDGETS = 10;

export const FORUM_NEW_TOPIC_ZONE_IDS = {
  /** Under the page title, full width: posting rules, a welcome note. */
  header: "header",
  /** Atop the side column, above "Where it goes", on wide screens. */
  sidebarTop: "sidebar-top",
  /** At the end of the side column, below "Ready to post". */
  sidebarBottom: "sidebar-bottom",
} as const;

/**
 * The Start a topic page, `/forum/create/topic`, as an editable page:
 * moderators with **Edit forum page widgets** arrange its zones on the page
 * itself. Every zone takes any installed widget and starts empty. Imported by
 * the API (to store and check layouts) and by the page (to render them).
 */
export const forumNewTopicPage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "forum:new-topic",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [FORUM_NEW_TOPIC_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [FORUM_NEW_TOPIC_ZONE_IDS.sidebarTop]: { max: ZONE_MAX_WIDGETS },
    [FORUM_NEW_TOPIC_ZONE_IDS.sidebarBottom]: { max: ZONE_MAX_WIDGETS },
  },
});
