// Reader routes need stable identifiers without constructing the editor schemas.
export const blogPostRef = {
  id: "blog.post",
  delivery: { path: "/blog/article/:slug" },
  /** `delivery.feed.key`: `/feeds/blog.rss`, `/feeds/blog/{categoryId}.atom`. */
  feed: { key: "blog" },
} as const;
export const blogCommentRef = { id: "blog.comment" } as const;
export const BLOG_COMMENT_MAX_DEPTH = 6;

/** Fallback language for both the published article and its live preview. */
export const BLOG_POST_DEFAULT_LOCALE = "en";
