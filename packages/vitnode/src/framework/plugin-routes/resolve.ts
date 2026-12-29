import { assertPluginId } from "@vitnode/api/lib/plugin-id";

import type { PackageMessagesSource } from "../package-messages/resolve.js";
import type { ResolvedPluginRoutesModule } from "./types.js";

import { localeFilesFromDeclaration } from "../package-messages/resolve.js";
import { PLUGIN_ROUTES_ERROR_PREFIX as ERROR_PREFIX } from "./diagnostics.js";

export { assertPluginId } from "@vitnode/api/lib/plugin-id";
export { toSingleQuotedLiteral } from "@vitnode/api/lib/source-literal";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const configuredPluginsFrom = (
  loaded: unknown,
  source: string,
): unknown[] => {
  if (!isRecord(loaded) || !isRecord(loaded.vitNodeConfig)) {
    throw new Error(
      `${ERROR_PREFIX} ${source} does not export \`vitNodeConfig\`. It has to, because the configured plugins are what the route registry is generated from.`,
    );
  }

  const { plugins } = loaded.vitNodeConfig;

  if (!Array.isArray(plugins)) {
    throw new Error(
      `${ERROR_PREFIX} \`vitNodeConfig.plugins\` in ${source} is not an array.`,
    );
  }

  return plugins;
};

/**
 * The id and locale files of every plugin an app configured. Only the config
 * module itself is evaluated.
 */
export const pluginsFromLoadedConfig = (
  loaded: unknown,
  source: string,
): (PackageMessagesSource & { routeBase?: string })[] =>
  configuredPluginsFrom(loaded, source).map((plugin, index) => {
    if (!isRecord(plugin) || typeof plugin.pluginId !== "string") {
      throw new Error(
        `${ERROR_PREFIX} \`vitNodeConfig.plugins[${String(index)}]\` in ${source} has no string \`pluginId\`.`,
      );
    }

    return {
      ...(typeof plugin.routeBase === "string"
        ? { routeBase: plugin.routeBase }
        : {}),
      localeFiles: localeFilesFromDeclaration(
        plugin.localeFiles,
        `\`vitNodeConfig.plugins[${String(index)}].localeFiles\` in ${source}`,
      ),
      pluginId: assertPluginId(plugin.pluginId, source),
    };
  });

export const pluginIdsFromLoadedConfig = (
  loaded: unknown,
  source: string,
): string[] =>
  pluginsFromLoadedConfig(loaded, source).map(plugin => plugin.pluginId);

export const routeDeclarationsFromRoutesModule = (
  loaded: unknown,
  source: string,
  routeBase?: string,
): unknown[] => {
  if (!isRecord(loaded) || !("routes" in loaded)) {
    throw new Error(
      `${ERROR_PREFIX} ${source} does not export \`routes\`. A plugin's routes module is \`export const routes = definePluginRoutes([...])\`.`,
    );
  }

  if (routeBase !== undefined && typeof loaded.createRoutes !== "function") {
    throw new Error(
      `${ERROR_PREFIX} ${source} must export createRoutes(baseUrl).`,
    );
  }

  const routes: unknown =
    routeBase !== undefined && typeof loaded.createRoutes === "function"
      ? loaded.createRoutes(routeBase)
      : loaded.routes;

  if (!Array.isArray(routes)) {
    throw new Error(`${ERROR_PREFIX} \`routes\` in ${source} is not an array.`);
  }

  const legacy = (routes as unknown[]).filter(
    route => isRecord(route) && typeof route.entry === "string",
  );

  if (legacy.length > 0) {
    throw new Error(
      `${ERROR_PREFIX} ${source} exports the old flat route manifest - ${String(legacy.length)} route${legacy.length === 1 ? "" : "s"} declaring an \`entry\`. Plugin routes are now a nested tree: replace each record with \`page()\`, \`layout()\` or \`index()\` from \`@vitnode/core/routing\`, move \`entry\` to \`component: lazy(() => import("./pages/..."))\`, rename \`namespaces\` to \`messages\`, and drop \`id\`, \`kind\`, \`parentId\` and \`searchEntry\`. See https://vitnode.com/docs/dev/routing.`,
    );
  }

  return routes as unknown[];
};

export const sortAndAssertUniquePlugins = (
  modules: readonly ResolvedPluginRoutesModule[],
): ResolvedPluginRoutesModule[] => {
  const sorted = [...modules].sort((a, b) => {
    if (a.pluginId === b.pluginId) return 0;

    return a.pluginId < b.pluginId ? -1 : 1;
  });

  const duplicates = sorted
    .filter(
      (module, index) =>
        index > 0 && module.pluginId === sorted[index - 1].pluginId,
    )
    .map(module => module.pluginId);

  if (duplicates.length > 0) {
    throw new Error(
      `${ERROR_PREFIX} Two plugins claim the same id: ${[...new Set(duplicates)].map(id => JSON.stringify(id)).join(", ")}. A plugin id is the package name, so an app cannot configure one twice.`,
    );
  }

  return sorted;
};
