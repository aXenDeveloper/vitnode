import { tablePath } from "@vitnode/api/routing/path";

import type { PluginRoutes } from "./tree";

import { definePluginRoutes, lazy, page } from "./tree";

/** The message namespaces every feature page renders with. */
const FEATURE_NAMESPACES = ["core.features", "core.global"];

/** Which of a feature's pages a route is; neither for its main one. */
export interface FeatureRoutePlace {
  /** The table one of its AdminCP pages lists. */
  admin?: string;
  /** One of its `pages`. */
  page?: string;
  /** The table whose rows have a page each. */
  rowsOf?: string;
}

export interface FeatureRoutes {
  /** The tables administrators manage in the AdminCP, each on a page. */
  admin?: readonly string[];
  /** Gives the module of one of the feature's pages. */
  load: (place: FeatureRoutePlace) => Promise<unknown>;
  name: string;
  /** Its other pages, by the last part of their URL. */
  pages?: readonly string[];
  /** The tables with `rowPages`, the first of which has `/{feature}/{id}`. */
  rowPages?: readonly string[];
}

/**
 * The address of a row's page: `/{feature}/{id}` for the first table that has
 * them, `/{feature}/{table}/{id}` for any other.
 */
export const featureRowPath = (
  { name, rowPages }: { name: string; rowPages: readonly string[] },
  table: string,
  id: number | string,
): string =>
  table === rowPages[0]
    ? `/${name}/${id}`
    : `/${name}/${tablePath(table)}/${id}`;

/** The navigation id of a feature's other page; no feature's name has `__`. */
export const featurePageLinkId = (feature: string, page: string): string =>
  `${feature}__${page}`;

/** Where the AdminCP lists one of a feature's tables; the first without `table`. */
export const featureAdminPath = (feature: string, table?: string): string =>
  `/admin/features/${feature}${table === undefined ? "" : `/${tablePath(table)}`}`;

/** The pages of the app's features, each under the name of its folder. */
export const featureRouteTree = (
  features: readonly FeatureRoutes[],
): PluginRoutes =>
  definePluginRoutes(
    features.flatMap(
      ({ admin = [], load, name, pages = [], rowPages = [] }) => {
        const route = (path: string, place: FeatureRoutePlace) =>
          page(path, {
            ...(place.admin === undefined ? {} : { area: "admin" as const }),
            component: lazy(async () => (await load(place)) as never),
            messages: FEATURE_NAMESPACES,
          });

        return [
          route(`/${name}`, {}),
          ...admin.map((table, index) =>
            route(featureAdminPath(name, index === 0 ? undefined : table), {
              admin: table,
            }),
          ),
          ...pages.map(key => route(`/${name}/${key}`, { page: key })),
          ...rowPages.map(rowsOf =>
            route(featureRowPath({ name, rowPages }, rowsOf, ":id"), {
              rowsOf,
            }),
          ),
        ];
      },
    ),
  );
