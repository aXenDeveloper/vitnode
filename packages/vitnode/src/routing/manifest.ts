import type {
  PluginRoute,
  PluginRouteManifest,
  PluginRouteSearchValidator,
  PluginRouteSource,
} from "@vitnode/api/routing/types";

import { routeMatchKey } from "@vitnode/api/routing/path";
import { PLUGIN_ROUTE_ID_SEPARATOR } from "@vitnode/api/routing/types";

import type { FlatPluginRoute } from "./flatten";
import type { PluginRouteGraph } from "./graph";
import type { PluginRouteLazyComponent } from "./tree";

import { PluginRouteError } from "./errors";
import { flattenPluginRoutes } from "./flatten";
import { buildPluginRouteGraph } from "./graph";
import { comparePluginRoutes } from "./order";

export { comparePluginRoutes };

export const pluginRouteId = (pluginId: string, routeId: string): string =>
  `${pluginId}${PLUGIN_ROUTE_ID_SEPARATOR}${routeId}`;

/**
 * Every plugin route in an application: the manifest is the data, and the maps
 * hold what data cannot, such as each route's lazy component and search schema.
 * All of them come out of one pass over one set of declarations, so they cannot
 * disagree.
 */
export interface CompiledPluginRouteTrees {
  components: Map<string, PluginRouteLazyComponent>;
  manifest: PluginRouteManifest;
  /**
   * Each route's pending component, for the routes that declared one. A map,
   * because the manifest is data and cannot hold a component.
   */
  pendingComponents: Map<string, React.FunctionComponent>;
  searchValidators: Map<string, PluginRouteSearchValidator>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readPluginId = (source: unknown): string => {
  const pluginId = isRecord(source) ? source.pluginId : undefined;

  if (typeof pluginId !== "string" || !/^\S+$/.test(pluginId)) {
    throw new PluginRouteError(
      `A plugin registered routes without a plugin id (got ${JSON.stringify(pluginId)}).`,
      { code: "invalid-plugin-id", pluginId: "" },
    );
  }

  return pluginId;
};

const builtRoute = (pluginId: string, flat: FlatPluginRoute): PluginRoute => ({
  area: flat.area,
  ...(flat.cache === undefined ? {} : { cache: flat.cache }),
  id: pluginRouteId(pluginId, flat.routeId),
  kind: flat.kind,
  messages: flat.messages,
  parentId:
    flat.parentId === null ? null : pluginRouteId(pluginId, flat.parentId),
  path: flat.path,
  pluginId,
  ...(flat.preload === undefined ? {} : { preload: flat.preload }),
  requires: flat.requires,
  routeId: flat.routeId,
  segments: flat.segments,
});

/**
 * Every configured plugin's route tree, flattened, validated and ordered. Pure.
 * Throws a {@link PluginRouteError} naming the plugin, the route and, on a
 * collision, both sides of it; it never drops a route quietly.
 *
 * `flattenPluginRoutes` checks each route and its tree, this checks that no two
 * routes claim one URL, and `buildPluginRouteGraph` checks the hierarchy.
 * Registration order only decides which plugin an error calls "first".
 */
export const compilePluginRouteGraph = (
  sources: readonly PluginRouteSource[],
): { graph: PluginRouteGraph; trees: CompiledPluginRouteTrees } => {
  const routes: PluginRoute[] = [];
  const components = new Map<string, PluginRouteLazyComponent>();
  const pendingComponents = new Map<string, React.FunctionComponent>();
  const searchValidators = new Map<string, PluginRouteSearchValidator>();
  const byId = new Map<string, PluginRoute>();
  const byPath = new Map<string, PluginRoute>();

  for (const source of sources) {
    const pluginId = readPluginId(source);

    for (const flat of flattenPluginRoutes(pluginId, source.routes)) {
      const route = builtRoute(pluginId, flat);
      const existingById = byId.get(route.id);

      if (existingById) {
        throw new PluginRouteError(
          `Duplicate plugin route "${route.id}": ${pluginId} declares two ${route.kind}s at "${route.path}". Derived from the route's kind and its path, so two of them mean two routes claiming one URL - give one of them a different path.`,
          {
            code: "duplicate-id",
            conflictsWith: {
              pluginId: existingById.pluginId,
              routeId: existingById.id,
            },
            path: route.path,
            pluginId,
            routeId: route.id,
          },
        );
      }

      // Keyed on the URLs the route matches rather than on its text, so
      // `/blog/:slug` and `/blog/:postId` collide. `area` is not part of the
      // key: both shells are pathless, so `main /foo` and `admin /foo` are one
      // URL claimed twice.
      //
      // Scoped by kind: a layout claims no URL, so a layout at `/settings` and
      // its index page are not a collision, while two pages or two layouts
      // there are.
      const pathKey = `${route.kind} ${routeMatchKey(route.segments)}`;
      const existingByPath = byPath.get(pathKey);

      if (existingByPath) {
        throw new PluginRouteError(
          `Plugin route path collision on "${route.path}" (${route.area}): ${existingByPath.pluginId} already owns "${existingByPath.path}" (${existingByPath.area}), and ${pluginId} declares "${route.path}". Both match the same URLs - a shell is pathless, so an area frames a page rather than moving it - and VitNode will not let a router's ordering decide which one answers. Give one of them a different path.`,
          {
            code: "duplicate-path",
            conflictsWith: {
              pluginId: existingByPath.pluginId,
              routeId: existingByPath.id,
            },
            path: route.path,
            pluginId,
            routeId: route.id,
          },
        );
      }

      byId.set(route.id, route);
      byPath.set(pathKey, route);
      routes.push(route);
      components.set(route.id, flat.component);

      if (flat.pendingComponent !== null) {
        pendingComponents.set(route.id, flat.pendingComponent);
      }

      if (flat.search !== null) searchValidators.set(route.id, flat.search);
    }
  }

  const manifest = routes.sort(comparePluginRoutes);

  // Building the graph validates the hierarchy. Keep it for the router so
  // mounting doesn't rebuild and revalidate every route at startup.
  return {
    graph: buildPluginRouteGraph(manifest),
    trees: { components, manifest, pendingComponents, searchValidators },
  };
};

/** The public result omits the graph's circular parent links. */
export const compilePluginRouteTrees = (
  sources: readonly PluginRouteSource[],
): CompiledPluginRouteTrees => compilePluginRouteGraph(sources).trees;

/** {@link compilePluginRouteTrees}, for a caller that only needs the data. */
export const buildPluginRouteManifest = (
  sources: readonly PluginRouteSource[],
): PluginRouteManifest => compilePluginRouteTrees(sources).manifest;
