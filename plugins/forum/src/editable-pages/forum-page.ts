import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of a forum page may hold. */
const ZONE_MAX_WIDGETS = 10;

export const FORUM_PAGE_ZONE_IDS = {
  /** Under the forum's header, above its subforums and topics. */
  header: "header",
  /** Immediately above the feed controls, inside the topic column. */
  beforeFeed: "before-feed",
  /** Below the end of the topic feed. */
  footer: "footer",
  /** Under subforums, or in the centered column when there are none. */
  sidebar: "sidebar",
} as const;

/**
 * Every forum's page, `/forum/:slug`, as one editable page: moderators with
 * **Edit forum page widgets** arrange its zones on any forum, and the layout
 * shows on all of them. Every zone takes any installed widget and starts
 * empty. Imported by the API (to store and check layouts) and by the page
 * (to render them).
 */
export const forumPage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "forum:forum",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [FORUM_PAGE_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [FORUM_PAGE_ZONE_IDS.beforeFeed]: { max: ZONE_MAX_WIDGETS },
    [FORUM_PAGE_ZONE_IDS.footer]: { max: ZONE_MAX_WIDGETS },
    [FORUM_PAGE_ZONE_IDS.sidebar]: { max: ZONE_MAX_WIDGETS },
  },
});
