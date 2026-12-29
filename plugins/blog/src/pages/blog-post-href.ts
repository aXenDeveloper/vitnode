import { contentDeliveryInternalPath } from "@vitnode/core/content";
import { CONTENT_COMMENT_ANCHOR_PREFIX } from "@vitnode/core/tanstack/comments";

import { blogPostRef } from "@/content/refs";

/** The article's own page, before the reader's locale prefix. */
export const blogPostHref = (slug: string): string =>
  contentDeliveryInternalPath({ definition: blogPostRef, slug }) ??
  `/blog/article/${encodeURIComponent(slug)}`;

/** The element id a comment's permalink scrolls to: `comment-{slug}`. */
export const commentAnchorId = (commentSlug: string): string =>
  `${CONTENT_COMMENT_ANCHOR_PREFIX}${commentSlug}`;
