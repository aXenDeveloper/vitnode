import type {
  PageCachePolicy,
  PageCacheRouteTable,
} from "@vitnode/api/page-cache/policy";

import { parseRoutePath } from "@vitnode/api/routing/path";

import {
  compareRouteSpecificity,
  pathnameParts,
  routeSegmentsMatch,
} from "../routing/match";

export interface PageCacheRouteMatch {
  path: string;
  policy: null | PageCachePolicy;
}

/**
 * Finds the route an internal pathname belongs to, the way the router would,
 * and answers with its policy.
 *
 * Every page route is in the table - cached or not - so a more specific
 * uncached route (`/blog/new`) is never answered by a cached pattern next to it
 * (`/blog/:slug`).
 */
export const createPageCacheMatcher = (table: PageCacheRouteTable) => {
  const routes = table
    .flatMap(({ path, maxAge, staleWhileRevalidate }) => {
      const parsed = parseRoutePath(path);
      if (!parsed.ok) return [];

      return [
        {
          path,
          policy:
            maxAge === undefined
              ? null
              : staleWhileRevalidate === undefined
                ? { maxAge }
                : { maxAge, staleWhileRevalidate },
          segments: parsed.segments,
        },
      ];
    })
    .sort(compareRouteSpecificity);

  // A static first segment outranks every parameter and catch-all.
  const byPrefix = Map.groupBy(routes, ({ segments: [first] }) =>
    first?.kind === "static" ? first.value.toLowerCase() : undefined,
  );
  const fallback = byPrefix.get(undefined);

  return (internalPathname: string): null | PageCacheRouteMatch => {
    let parts: string[];
    try {
      parts = pathnameParts(internalPathname).map(part =>
        decodeURIComponent(part),
      );
    } catch {
      return null;
    }

    const matches = (candidate: (typeof routes)[number]) =>
      routeSegmentsMatch(candidate.segments, parts);
    const route =
      (parts.length
        ? byPrefix.get(parts[0].toLowerCase())?.find(matches)
        : undefined) ?? fallback?.find(matches);

    return route === undefined
      ? null
      : { path: route.path, policy: route.policy };
  };
};
