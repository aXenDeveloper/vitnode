/**
 * The message namespaces the two discovery screens declare. Their own module
 * because `routes.tsx` imports them and is read by the build in Node, without
 * the loaders' query modules.
 */
export const DISCOVER_NAMESPACES = [
  "core.global",
  "core.search",
  "core.tags",
] as const;

export const SEARCH_NAMESPACES = [
  "core.global",
  "core.search",
  "core.tags",
] as const;
