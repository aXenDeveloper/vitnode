import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of the blog's main page may hold. */
const ZONE_MAX_WIDGETS = 10;

export const BLOG_HOME_ZONE_IDS = {
  /** Under the title, above the top stories: announcements, a hero. */
  header: "header",
  /** Between the top stories and the list of articles. */
  beforeList: "before-list",
  /** Full-width row below the list and the sidebar. */
  footer: "footer",
  /** Beside the list, above the categories, on wide screens. */
  sidebarTop: "sidebar-top",
  /** Beside the list, below the categories, on wide screens. */
  sidebarBottom: "sidebar-bottom",
} as const;

/**
 * The blog's main page, `/blog`, as an editable page: moderators with
 * **Edit blog page widgets** arrange its zones on the page itself. Category
 * pages don't show them. Every zone takes any installed widget and starts
 * empty. Imported by the API (to store and check layouts) and by the page (to
 * render them).
 */
export const blogHomePage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "blog:home",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [BLOG_HOME_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [BLOG_HOME_ZONE_IDS.beforeList]: { max: ZONE_MAX_WIDGETS },
    [BLOG_HOME_ZONE_IDS.footer]: { max: ZONE_MAX_WIDGETS },
    [BLOG_HOME_ZONE_IDS.sidebarTop]: { max: ZONE_MAX_WIDGETS },
    [BLOG_HOME_ZONE_IDS.sidebarBottom]: { max: ZONE_MAX_WIDGETS },
  },
});
