import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of a topic page may hold. */
const ZONE_MAX_WIDGETS = 10;

export const FORUM_TOPIC_ZONE_IDS = {
  /** Above the topic, full width over the sidebar too: announcements, rules. */
  header: "header",
  /** Between the opening post and its comments. */
  afterPost: "after-post",
  /** Below the comments. */
  footer: "footer",
  /** A column beside the topic, on wide screens; absent while empty. */
  sidebar: "sidebar",
} as const;

/**
 * Every topic's page, `/forum/topics/:slug`, as one editable page: moderators
 * with **Edit forum page widgets** arrange its zones on any topic, and the
 * layout shows on all of them. Every zone takes any installed widget and
 * starts empty. Imported by the API (to store and check layouts) and by the
 * page (to render them).
 */
export const forumTopicPage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "forum:topic",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [FORUM_TOPIC_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [FORUM_TOPIC_ZONE_IDS.afterPost]: { max: ZONE_MAX_WIDGETS },
    [FORUM_TOPIC_ZONE_IDS.footer]: { max: ZONE_MAX_WIDGETS },
    [FORUM_TOPIC_ZONE_IDS.sidebar]: { max: ZONE_MAX_WIDGETS },
  },
});
