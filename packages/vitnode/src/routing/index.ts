export type { AuthoredPluginRouteOptions } from "./authoring";
export { definePluginRoute } from "./authoring";
export type { PluginRouteErrorCode, PluginRouteErrorDetails } from "./errors";
export { PluginRouteError } from "./errors";
export type { FlatPluginRoute } from "./flatten";
export { flattenPluginRoutes, pluginRouteIdFor } from "./flatten";
export type { PluginRouteGraph, PluginRouteNode } from "./graph";
export { buildPluginRouteGraph, pluginRouteNamespaces } from "./graph";
export type { CompiledPluginRouteTrees } from "./manifest";
export {
  buildPluginRouteManifest,
  compilePluginRouteTrees,
  pluginRouteId,
} from "./manifest";
export type {
  CheckedPluginRouteModule,
  CheckedPluginRouteOptions,
  PluginRouteBreadcrumbDeclaration,
  PluginRouteBreadcrumbGroup,
  PluginRouteBreadcrumbProps,
  PluginRouteContext,
  PluginRouteHead,
  PluginRouteHeadArgs,
  PluginRouteLayoutModule,
  PluginRouteLoadArgs,
  PluginRouteLoadComponentsArgs,
  PluginRouteModule,
  PluginRouteOpenGraph,
  PluginRouteOpenGraphImage,
  PluginRouteOptions,
  PluginRoutePageModule,
  PluginRoutePageProps,
  PluginRouteRobots,
  PluginRouteTranslator,
} from "./module";
export { readPluginRouteModule } from "./module";
export {
  fitNamespaceList,
  MAX_NAMESPACE_DEPTH,
  MAX_NAMESPACE_LENGTH,
  MAX_NAMESPACES,
  namespaceProblem,
  normalizeNamespaceList,
} from "./namespaces";
export { comparePluginRoutes } from "./order";

export type {
  PluginRouteComponent,
  PluginRouteDeclaration,
  PluginRouteDeclarationSource,
  PluginRouteEagerComponentRejected,
  PluginRouteIndexOptions,
  PluginRouteLayoutOptions,
  PluginRouteLazyComponent,
  PluginRoutePageOptions,
  PluginRoutes,
  PluginRouteSearchSchema,
} from "./tree";
export {
  definePluginRoutes,
  defineRoutes,
  index,
  isPluginRouteDeclaration,
  isPluginRouteLazyComponent,
  layout,
  lazy,
  page,
} from "./tree";
export type { ParseRoutePathResult } from "@vitnode/api/routing/path";
export {
  formatRoutePath,
  parseRoutePath,
  relativeRouteSegments,
  routeMatchKey,
  routeMatchKeyFromTanStackPath,
  toNextRoutePath,
  toTanStackRoutePath,
} from "@vitnode/api/routing/path";
export type {
  PluginRoute,
  PluginRouteArea,
  PluginRouteKind,
  PluginRouteManifest,
  PluginRoutePreload,
  PluginRouteRequirement,
  PluginRouteSearchValidator,
  PluginRouteSegment,
  PluginRouteSource,
} from "@vitnode/api/routing/types";
export {
  PLUGIN_ROUTE_AREAS,
  PLUGIN_ROUTE_ID_SEPARATOR,
  PLUGIN_ROUTE_KINDS,
  PLUGIN_ROUTE_REQUIREMENTS,
} from "@vitnode/api/routing/types";
