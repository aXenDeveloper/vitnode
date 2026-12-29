import type { PageCacheRoute } from "@vitnode/api/page-cache/policy";

const quote = (value: string): string =>
  `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

const routeLiteral = (route: PageCacheRoute): string =>
  [
    `path: ${quote(route.path)}`,
    ...(route.maxAge === undefined ? [] : [`maxAge: ${String(route.maxAge)}`]),
    ...(route.staleWhileRevalidate === undefined
      ? []
      : [`staleWhileRevalidate: ${String(route.staleWhileRevalidate)}`]),
  ].join(", ");

/**
 * `pageCacheBuildId` and `pageCacheRoutes`: every page route of the app, with
 * the HTML cache policy resolved from the routes' own `cache` options and
 * `vitNodeConfig.pageCache`.
 */
export const pageCacheDeclarations = (
  routes: readonly PageCacheRoute[],
): string =>
  `export const pageCacheBuildId: string = import.meta.env.VITNODE_BUILD_ID\n\nexport const pageCacheRoutes: PageCacheRouteTable = [\n${routes
    .map(route => `  { ${routeLiteral(route)} },\n`)
    .join("")}]\n`;
