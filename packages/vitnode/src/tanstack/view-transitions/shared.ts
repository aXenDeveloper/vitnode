/** A part of an item that travels between a list and the item's own page. */
export type SharedPart = "avatar" | "cover" | "title";

/**
 * Marks one part of a list item, so it travels to the page at `path` when the
 * item opens, and back again when the visitor returns. Only the opened item
 * takes part, so any number of items can be marked. Mark the same part on the
 * item's page with `sharedPagePart`.
 *
 * Share up to three small, matching shapes: a title into a heading, a cover
 * into a cover, an avatar into a bigger avatar.
 *
 * @example
 * ```tsx
 * <Link to={href}>
 *   <img {...sharedItemPart(href, "cover")} src={cover} />
 *   <h2 {...sharedItemPart(href, "title")}>{title}</h2>
 * </Link>
 * ```
 */
export const sharedItemPart = (path: string, part: SharedPart) => ({
  "data-shared-item": path,
  "data-shared-part": part,
});

/**
 * Marks the counterpart of `sharedItemPart` on the item's own page. Use each
 * part once per page.
 *
 * @example
 * ```tsx
 * <h1 {...sharedPagePart("title")}>{title}</h1>
 * ```
 */
export const sharedPagePart = (part: SharedPart) => ({
  "data-shared-page-part": part,
});
