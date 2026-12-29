/**
 * The search results for records carrying every one of `slugs`, optionally
 * narrowed by a text `term`: `/search?tags=postgresql,performance`. Shareable;
 * the API resolves renamed and merged slugs. Browser-safe and dependency-free,
 * so a card can link a tag without loading the search screen.
 */
export const contentTagSearchHref = (
  slugs: readonly string[],
  term?: string,
): string => {
  const params = new URLSearchParams();
  if (term) params.set("search", term);
  if (slugs.length > 0) params.set("tags", slugs.join(","));
  const query = params.toString().replaceAll("%2C", ",");

  return query === "" ? "/search" : `/search?${query}`;
};

/**
 * Labels from pasted text, for the tag input: split on commas, semicolons,
 * tabs and new lines, a leading `#` dropped, blanks and repeats removed.
 */
export const splitPastedTagLabels = (text: string): string[] => [
  ...new Set(
    text
      .split(/[,;\n\r\t]+/u)
      .map(part => part.replace(/^\s*#/u, "").trim())
      .filter(part => part !== ""),
  ),
];
