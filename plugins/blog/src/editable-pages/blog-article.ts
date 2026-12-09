import { defineEditablePage } from "@vitnode/api/content/editor";

import { staffPermissions } from "@/staff-permissions";

/** Widgets one zone of an article page may hold. */
const ZONE_MAX_WIDGETS = 10;

export const BLOG_ARTICLE_ZONE_IDS = {
  /** Above the article's title: announcements, a newsletter call. */
  header: "header",
  /** Between the article and its comments. */
  afterArticle: "after-article",
  /** Below the comments. */
  footer: "footer",
  /** Beside the article, above "On this page", on wide screens. */
  sidebarTop: "sidebar-top",
  /** Beside the article, below "On this page", on wide screens. */
  sidebarBottom: "sidebar-bottom",
} as const;

/**
 * Every article's page, `/blog/article/:slug`, as one editable page:
 * moderators with **Edit blog page widgets** arrange its zones on any article,
 * and the layout shows on all of them. Every zone takes any installed widget
 * and starts empty. Imported by the API (to store and check layouts) and by
 * the page (to render them).
 */
export const blogArticlePage = defineEditablePage({
  // Stored layouts are keyed by this id: never change it.
  id: "blog:article",

  permission: staffPermissions.moderator.widgets.canEdit,

  zones: {
    [BLOG_ARTICLE_ZONE_IDS.header]: { max: ZONE_MAX_WIDGETS },
    [BLOG_ARTICLE_ZONE_IDS.afterArticle]: { max: ZONE_MAX_WIDGETS },
    [BLOG_ARTICLE_ZONE_IDS.footer]: { max: ZONE_MAX_WIDGETS },
    [BLOG_ARTICLE_ZONE_IDS.sidebarTop]: { max: ZONE_MAX_WIDGETS },
    [BLOG_ARTICLE_ZONE_IDS.sidebarBottom]: { max: ZONE_MAX_WIDGETS },
  },
});
