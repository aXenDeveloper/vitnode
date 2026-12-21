import type { FrontendPluginInventoryEntry } from "@vitnode/api/lib/plugin-manifest";
import type { ResolvedPageCacheConfig } from "@vitnode/api/page-cache/config";
import type { Plugin } from "vite";

import { pageCacheConfigFromLoadedConfig } from "@vitnode/api/page-cache/config";
import { createJiti } from "jiti";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import {
  dirname,
  join,
  relative,
  resolve as resolvePath,
  sep,
} from "node:path";
import { pathToFileURL } from "node:url";

import type { ResolvedPageCacheRoute } from "../../page-cache/resolve";
import type { ResolvedAdminNavModule } from "../admin-nav";
import type { ResolvedApiPluginModule } from "../api-registry";
import type { ResolvedBlocksModule } from "../blocks-registry";
import type { ResolvedContentRegistryModule } from "../content-registry";
import type { PackageMessagesSource } from "../package-messages";
import type {
  CompiledPluginRoutes,
  ContentUrlSource,
  HostRoutePath,
  LocaleRoutePathsConfig,
  PluginRouteCompilerSource,
} from "../plugin-routes";
import type { RouteReportEntry, RouteReportInput } from "./route-report";

import {
  pageCacheRouteTable,
  resolvePageCacheRoutes,
} from "../../page-cache/resolve";
import { generateAdminNavSource } from "../admin-nav";
import { generateApiConfigSource } from "../api-config";
import { generateApiRegistrySource } from "../api-registry";
import { generateBlocksRegistrySource } from "../blocks-registry";
import { generateContentRegistrySource } from "../content-registry";
import {
  generatePackageMessagesSource,
  resolvePackageMessagesModules,
} from "../package-messages";
import {
  PLUGIN_MANIFEST_SUBPATH,
  pluginInventoryFromLoadedConfig,
} from "../plugin-inventory";
import {
  compilePluginRoutes,
  configuredPluginsFrom,
  contentTypesFromContentModule,
  CORE_PLUGIN_ID,
  hostRoutePathsFromFiles,
  hostRouteSegments,
  i18nFromLoadedConfig,
  lazyImportSpecifier,
  pluginsFromLoadedConfig,
  routeDeclarationsFromRoutesModule,
} from "../plugin-routes";
import { generateServerRegistrySource } from "../server-registry";
import { contentSitemapSourcesFrom } from "../sitemap-sources";
import {
  assertNoLegacyGeneratedImports,
  GENERATED_DIR,
  GENERATED_FILES,
  removeLegacyGeneratedFiles,
} from "./generated-files";
import { createGenerationQueue } from "./generation-queue";
import { importFreshModule } from "./module-version";
import { buildRouteReport } from "./route-report";

const ROUTES_SUBPATH = "routes";

const LEGACY_MANIFEST_SUBPATH = "routes/manifest";

const ADMIN_NAV_SUBPATH = "admin/nav";

const ADMIN_CONTENT_SUBPATH = "admin/content";

const WIDGETS_SUBPATH = "widgets";

const BLOCKS_SUBPATH = "blocks";

const CORE_BLOCKS_SUBPATH = "widgets/built-in";

const API_CONFIG_SUBPATH = "config.api";

const CONTENT_TYPES_SUBPATH = "content";

const ERROR_PREFIX = "[VitNode plugin routes]";

/** Where a file-based router keeps an app's own route files, by convention. */
const DEFAULT_HOST_ROUTES_DIR = join("src", "routes");

export interface VitNodePluginRoutesOptions {
  /** The app's root directory, where `src/vitnode.config.ts` lives. */
  appRoot: string;

  /**
   * Where the app's own route files are, relative to `appRoot`. They are read
   * so plugin routes can be checked for collisions with them and content URLs
   * can count them as pages. Defaults to the `routesDirectory` in
   * `tsr.config.json`, else `src/routes`; `null` reads none.
   */
  hostRoutesDir?: null | string;
}

/** Everything the plugin reads and writes, derived from the app root. */
const pathsFor = (appRoot: string) => ({
  /** The configured plugin list, and the only place it is read from. */
  config: join(appRoot, "src", "vitnode.config.ts"),

  /** Every generated registry lives here, one file per load boundary. */
  generatedDir: join(appRoot, GENERATED_DIR),

  adminNav: join(appRoot, GENERATED_DIR, GENERATED_FILES.adminNav),

  /** `contentModules` and `frontendPlugins`, read by the API config. */
  apiConfig: join(appRoot, GENERATED_DIR, GENERATED_FILES.apiConfig),

  apiRegistry: join(appRoot, GENERATED_DIR, GENERATED_FILES.apiRegistry),

  blocksRegistry: join(appRoot, GENERATED_DIR, GENERATED_FILES.blocksRegistry),

  contentRegistry: join(
    appRoot,
    GENERATED_DIR,
    GENERATED_FILES.contentRegistry,
  ),

  packageMessages: join(
    appRoot,
    GENERATED_DIR,
    GENERATED_FILES.packageMessages,
  ),

  registry: join(appRoot, GENERATED_DIR, GENERATED_FILES.registry),

  /** The page cache table and sitemap manifest, read by the server entry. */
  server: join(appRoot, GENERATED_DIR, GENERATED_FILES.server),

  /** The file-based router's config, read only for where the routes are. */
  routerConfig: join(appRoot, "tsr.config.json"),
});

export const resolverFor = (appRoot: string) => {
  const requireFromApp = createRequire(join(appRoot, "package.json"));

  return (specifier: string): null | string => {
    try {
      const file = requireFromApp.resolve(specifier);

      return existsSync(file) ? file : null;
    } catch {
      return null;
    }
  };
};

interface AppConfig {
  i18n: LocaleRoutePathsConfig | undefined;
  inventory: FrontendPluginInventoryEntry[];
  pageCache: ResolvedPageCacheConfig;
  plugins: PackageMessagesSource[];
}

const readAppConfig = async (
  appRoot: string,
  configPath: string,
): Promise<AppConfig> => {
  const jiti = createJiti(pathToFileURL(join(appRoot, "package.json")).href, {
    interopDefault: true,
    moduleCache: false,
  });
  const loaded = await jiti.import(configPath);
  const source = relative(appRoot, configPath);

  return {
    i18n: i18nFromLoadedConfig(loaded),
    inventory: pluginInventoryFromLoadedConfig(
      configuredPluginsFrom(loaded, source),
      source,
    ),
    pageCache: pageCacheConfigFromLoadedConfig(loaded),
    plugins: pluginsFromLoadedConfig(loaded, source),
  };
};

export const configuredPluginIds = async (
  appRoot: string,
): Promise<string[]> => {
  const { plugins } = await readAppConfig(appRoot, pathsFor(appRoot).config);

  return plugins.map(plugin => plugin.pluginId);
};

const readPluginRoutes = async (
  pluginId: string,
  resolvePackageFile: (specifier: string) => null | string,
): Promise<{ source: PluginRouteCompilerSource; watch: null | string }> => {
  const specifier = `${pluginId}/${ROUTES_SUBPATH}`;
  const file = resolvePackageFile(specifier);

  if (file === null) {
    // Core always ships a routes module, so failing to resolve one means the
    // package has not been built - which is worth saying outright rather than
    // silently serving an application with none of its own screens.
    if (pluginId === CORE_PLUGIN_ID) {
      throw new Error(
        `${ERROR_PREFIX} Could not resolve "${specifier}". Every VitNode application gets core's own routes from it, so this usually means @vitnode/core has not been built yet - run its \`build:plugins\` script.`,
      );
    }

    assertNoLegacyRouteManifest(pluginId, resolvePackageFile);

    return { source: { pluginId }, watch: null };
  }

  const loaded = await importFreshModule(file);

  return {
    source: {
      pluginId,
      routes: routeDeclarationsFromRoutesModule(loaded, specifier),
      routesSpecifier: specifier,
    },
    watch: file,
  };
};

/**
 * Fails the build for a plugin that still declares the flat route manifest.
 *
 * Only reached when the plugin exports no `routes` module, which is exactly the
 * shape a plugin written against the previous API has: `routes/manifest`
 * resolves and `routes` does not. Without this it is indistinguishable from a
 * plugin that ships no pages, so every one of its URLs would 404 with nothing
 * anywhere saying why.
 */
const assertNoLegacyRouteManifest = (
  pluginId: string,
  resolvePackageFile: (specifier: string) => null | string,
): void => {
  const legacy = `${pluginId}/${LEGACY_MANIFEST_SUBPATH}`;

  if (resolvePackageFile(legacy) === null) return;

  throw new Error(
    `${ERROR_PREFIX} Plugin "${pluginId}" exports "${legacy}" but no "${pluginId}/${ROUTES_SUBPATH}". Plugin routes are now a nested tree in the plugin's own \`src/routes.ts\`: export \`routes = definePluginRoutes([...])\` built from \`page()\`, \`layout()\` and \`index()\`, with each module named by \`component: lazy(() => import("./pages/..."))\` instead of an \`entry\` string. See https://vitnode.com/docs/dev/routing.`,
  );
};

export interface PluginContentModuleFile {
  file: string;
  pluginId: string;
  specifier: string;
}

export const resolvePluginContentModules = (
  pluginIds: readonly string[],
  resolvePackageFile: (specifier: string) => null | string,
): PluginContentModuleFile[] =>
  pluginIds.flatMap(pluginId => {
    const specifier = `${pluginId}/${CONTENT_TYPES_SUBPATH}`;
    const file = resolvePackageFile(specifier);

    return file === null ? [] : [{ file, pluginId, specifier }];
  });

export const loadPluginContentUrls = async (
  modules: readonly PluginContentModuleFile[],
  importFile: (file: string) => Promise<unknown> = importFreshModule,
): Promise<ContentUrlSource[]> =>
  Promise.all(
    modules.map(
      async ({ file, pluginId, specifier }): Promise<ContentUrlSource> => ({
        contentTypes: contentTypesFromContentModule(
          await importFile(file),
          pluginId,
          specifier,
        ),
        pluginId,
        specifier,
      }),
    ),
  );

/** Where an app's own route files are, and which of them are not routes. */
interface HostRoutesConfig {
  dir: null | string;
  /** The router's own `routeFileIgnorePattern`, if it declares one. */
  ignore: null | RegExp;
}

const hostRoutesConfigFor = (
  appRoot: string,
  configured: null | string | undefined,
): HostRoutesConfig => {
  if (configured === null) return { dir: null, ignore: null };

  const declared = ((): { ignore?: unknown; routes?: unknown } => {
    try {
      const parsed: unknown = JSON.parse(
        readFileSync(pathsFor(appRoot).routerConfig, "utf8"),
      );

      if (typeof parsed !== "object" || parsed === null) return {};

      const config = parsed as {
        routeFileIgnorePattern?: unknown;
        routesDirectory?: unknown;
      };

      return {
        ignore: config.routeFileIgnorePattern,
        routes: config.routesDirectory,
      };
    } catch {
      // No `tsr.config.json`, or one that is not JSON.
      return {};
    }
  })();

  const ignore = ((): null | RegExp => {
    if (typeof declared.ignore !== "string" || declared.ignore.length === 0) {
      return null;
    }

    try {
      return new RegExp(declared.ignore);
    } catch {
      // Not a pattern this build can compile. The router will complain about it
      // in its own words; refusing to check anything here would be worse.
      return null;
    }
  })();

  if (configured !== undefined) {
    return { dir: resolvePath(appRoot, configured), ignore };
  }

  return {
    dir:
      typeof declared.routes === "string" && declared.routes.length > 0
        ? resolvePath(appRoot, declared.routes)
        : join(appRoot, DEFAULT_HOST_ROUTES_DIR),
    ignore,
  };
};

/** Every file under a directory, relative to it, in a deterministic order. */
const filesUnder = (directory: string, prefix = ""): string[] => {
  const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  );

  return entries.flatMap(entry => {
    if (entry.name.startsWith(".") || entry.name === "node_modules") return [];

    const here = prefix === "" ? entry.name : `${prefix}/${entry.name}`;

    return entry.isDirectory()
      ? filesUnder(join(directory, entry.name), here)
      : [here];
  });
};

/**
 * Every URL this application's own route files claim, or none.
 *
 * Read from the file *names* - nothing is imported and no router is loaded - and
 * silently empty when the app has no such directory, which is the correct answer
 * for a VitNode app on Vite that is not using a file-based router at all.
 */
const readHostRoutes = (
  appRoot: string,
  { dir, ignore }: HostRoutesConfig,
): HostRoutePath[] => {
  if (dir === null || !existsSync(dir)) return [];

  const prefix = relative(appRoot, dir).replaceAll(sep, "/");
  const files = filesUnder(dir).filter(
    file =>
      ignore === null || !(ignore.test(file) || ignore.test(join(dir, file))),
  );

  return hostRoutePathsFromFiles(files).map(hostRoute => ({
    ...hostRoute,
    // Relative to the app root, because that is the path an author would type
    // to open the file the diagnostic is telling them about.
    file: prefix === "" ? hostRoute.file : `${prefix}/${hostRoute.file}`,
  }));
};

/**
 * Which configured plugins export an optional browser-safe subpath.
 *
 * Resolution *is* the discovery: a plugin appears in a projection by exporting
 * the module and is silently absent otherwise, which is the same contract the
 * route manifest has and for the same reason - most plugins contribute neither
 * navigation nor content types, and an app that installs one must not fail to
 * build over it.
 *
 * Nothing is imported here. Both modules are browser-safe by contract but both
 * are also React - `admin/content` carries a plugin's editor fields and form
 * layouts outright - and a build tool has no business evaluating them: what a
 * generated file needs is a specifier, and a specifier is a string. The resolved
 * files are returned for the dev server to watch, so a plugin *gaining* one
 * while the server runs regenerates rather than requiring a restart.
 *
 * Ordered by the configured plugin list, and re-sorted by each generator - so
 * the bytes depend on which plugins are configured and on nothing else.
 *
 * ## The two subpaths are discovered independently, and that is the contract
 *
 * One call per projection, each asking only whether *its own* module resolves.
 * A plugin may export `admin/nav` and not `admin/content` - an AdminCP settings
 * screen that registers no content types - or `admin/content` and no navigation
 * beyond the entries its content types already imply, or neither. None of those
 * is a misconfiguration, and nothing anywhere compares the two resulting lists:
 * navigation describes what exists, a content registration describes how it is
 * edited, and they are separate concepts that happen to be discovered in one
 * pass over one configured plugin list.
 *
 * Exported for `./plugin-routes.test.ts`, which drives it with a synthetic
 * resolver - the only way to state the independence above without inventing two
 * fixture packages. Deliberately absent from `./index.ts`: this is not part of
 * `@vitnode/core/framework/vite`'s public surface.
 */
export const readOptionalPluginModules = <
  T extends { pluginId: string; specifier: string },
>(
  pluginIds: readonly string[],
  subpath: string,
  resolvePackageFile: (specifier: string) => null | string,
): { modules: T[]; watch: string[] } => {
  const modules: T[] = [];
  const watch: string[] = [];

  for (const pluginId of pluginIds) {
    const specifier = `${pluginId}/${subpath}`;
    const file = resolvePackageFile(specifier);

    if (file === null) continue;

    modules.push({ pluginId, specifier } as T);
    watch.push(file);
  }

  return { modules, watch };
};

/**
 * Fails the build for a page or layout module the plugin names and does not
 * have.
 *
 * The one check in this layer that cannot be pure, and the one thing a generated
 * file no longer does on the app's behalf: a page is reached through the literal
 * `import()` inside its own plugin's `lazy()` call, so nothing in the app's
 * source names it and nothing in the app's build resolves it until a visitor
 * navigates. Left unchecked, a mistyped page path is a broken chunk request in a
 * browser rather than a failed build.
 *
 * Best effort by construction, and deliberately so. `lazyImportSpecifier` reads
 * the specifier off the compiled callback and answers `null` for anything it
 * cannot be sure about - a bundler-rewritten import, a computed one, a bare
 * package specifier - and this skips those rather than guessing. A check that
 * failed a build over a callback it misread would be worse than no check.
 */
export const assertComponentsImportable = (
  compiled: CompiledPluginRoutes,
  routesFiles: ReadonlyMap<string, string>,
): void => {
  for (const route of compiled.manifest) {
    const component = compiled.components.get(route.id);
    const specifier =
      component === undefined ? null : lazyImportSpecifier(component.load);
    const from = routesFiles.get(route.pluginId);

    if (specifier === null || from === undefined) continue;

    const file = resolvePath(dirname(from), specifier);
    const candidates = [
      file,
      `${file}.js`,
      `${file}.mjs`,
      join(file, "index.js"),
    ];

    if (candidates.some(candidate => existsSync(candidate))) continue;

    throw new Error(
      `${ERROR_PREFIX} Plugin "${route.pluginId}" declares the ${route.kind} at "${route.path}" with \`lazy(() => import("${specifier}"))\`, which does not resolve to a file next to ${relative(process.cwd(), from)}. Check the path and that ${route.pluginId}'s build output is up to date.`,
    );
  }
};

const discover = async (
  appRoot: string,
  options: VitNodePluginRoutesOptions,
  onLoaded?: (watch: string[]) => void,
) => {
  const paths = pathsFor(appRoot);
  const resolvePackageFile = resolverFor(appRoot);
  const { i18n, inventory, pageCache, plugins } = await readAppConfig(
    appRoot,
    paths.config,
  );
  const pluginIds = plugins.map(plugin => plugin.pluginId);
  const packageMessages = resolvePackageMessagesModules(
    plugins,
    relative(appRoot, paths.config),
  );
  // Core first, always, and never from the configured list: core is not a
  // plugin, its screens are what makes an application a VitNode application, and
  // an app that could forget to configure them would be an app with no `/login`.
  // `assertPluginId` refuses a plugin that claims this id, so there is exactly
  // one source under it.
  const loaded = await Promise.all(
    [CORE_PLUGIN_ID, ...pluginIds].map(async pluginId =>
      readPluginRoutes(pluginId, resolvePackageFile),
    ),
  );
  const contentModules = resolvePluginContentModules(
    pluginIds,
    resolvePackageFile,
  );
  const adminNav = readOptionalPluginModules<ResolvedAdminNavModule>(
    pluginIds,
    ADMIN_NAV_SUBPATH,
    resolvePackageFile,
  );
  const contentRegistry =
    readOptionalPluginModules<ResolvedContentRegistryModule>(
      pluginIds,
      ADMIN_CONTENT_SUBPATH,
      resolvePackageFile,
    );
  const apiRegistry = readOptionalPluginModules<ResolvedApiPluginModule>(
    pluginIds,
    API_CONFIG_SUBPATH,
    resolvePackageFile,
  );
  const coreBlocks = readOptionalPluginModules<ResolvedBlocksModule>(
    [CORE_PLUGIN_ID],
    CORE_BLOCKS_SUBPATH,
    resolvePackageFile,
  );
  const pluginWidgets = readOptionalPluginModules<ResolvedBlocksModule>(
    pluginIds,
    WIDGETS_SUBPATH,
    resolvePackageFile,
  );
  const pluginManifests = readOptionalPluginModules<{
    pluginId: string;
    specifier: string;
  }>(pluginIds, PLUGIN_MANIFEST_SUBPATH, resolvePackageFile);
  const remainingPluginIds = pluginIds.filter(
    id => !pluginWidgets.modules.some(m => m.pluginId === id),
  );
  const legacyPluginBlocks = readOptionalPluginModules<ResolvedBlocksModule>(
    remainingPluginIds,
    BLOCKS_SUBPATH,
    resolvePackageFile,
  );
  const pluginBlocks = {
    modules: [...pluginWidgets.modules, ...legacyPluginBlocks.modules],
    watch: [...pluginWidgets.watch, ...legacyPluginBlocks.watch],
  };

  const watch = [
    ...loaded.flatMap(({ watch: file }) => file ?? []),
    ...adminNav.watch,
    ...contentRegistry.watch,
    ...apiRegistry.watch,
    ...coreBlocks.watch,
    ...pluginBlocks.watch,
    ...contentModules.map(({ file }) => file),
    ...pluginManifests.watch,
  ];

  onLoaded?.(watch);

  const contentUrls = await loadPluginContentUrls(contentModules);

  const hostRoutes = readHostRoutes(
    appRoot,
    hostRoutesConfigFor(appRoot, options.hostRoutesDir),
  );
  const compiled = compilePluginRoutes({
    contentUrls,
    hostRoutes,
    i18n,
    sources: loaded.map(({ source }) => source),
  });

  assertComponentsImportable(
    compiled,
    new Map(
      loaded.flatMap(({ source, watch: file }) =>
        file === null ? [] : [[source.pluginId, file] as const],
      ),
    ),
  );

  const pageCacheRoutes = resolvePageCacheRoutes({
    config: pageCache,
    hostRoutes: hostRoutes.flatMap(hostRoute => {
      const segments = hostRouteSegments(hostRoute.path);

      return segments === null ? [] : [{ file: hostRoute.file, segments }];
    }),
    pluginRoutes: compiled.manifest,
  });

  const sitemapSources = contentSitemapSourcesFrom({
    contentUrls,
    locales: i18n?.locales.map(locale => locale.code) ?? [],
  });

  return {
    adminNav: adminNav.modules,
    apiRegistry: apiRegistry.modules,
    blocksRegistry: [...coreBlocks.modules, ...pluginBlocks.modules],
    compiled,
    contentModules: contentModules.map(({ pluginId, specifier }) => ({
      pluginId,
      specifier,
    })),
    contentRegistry: contentRegistry.modules,
    hostRoutes,
    i18n,
    inventory,
    packageMessages,
    pageCache,
    pageCacheRoutes,
    sitemapSources,
    watch,
  };
};

const writeIfChanged = async (path: string, source: string): Promise<void> => {
  const current = existsSync(path) ? await readFile(path, "utf8") : null;

  if (current !== source) await writeFile(path, source, "utf8");
};

type DiscoveredRoutes = Omit<
  RouteReportInput,
  "htmlPaths" | "i18n" | "pageCacheRoutes"
> & {
  i18n: RouteReportInput["i18n"] | undefined;
  pageCache: ResolvedPageCacheConfig;
  pageCacheRoutes: ResolvedPageCacheRoute[];
};

/** All eight generated files, from one discovery pass. */
const writeGenerated = async (
  appRoot: string,
  options: VitNodePluginRoutesOptions,
  onLoaded?: (watch: string[]) => void,
): Promise<DiscoveredRoutes> => {
  const paths = pathsFor(appRoot);
  const {
    adminNav,
    apiRegistry,
    blocksRegistry,
    compiled,
    contentModules,
    contentRegistry,
    hostRoutes,
    i18n,
    inventory,
    packageMessages,
    pageCache,
    pageCacheRoutes,
    sitemapSources,
  } = await discover(appRoot, options, onLoaded);

  await mkdir(paths.generatedDir, { recursive: true });
  await Promise.all([
    writeIfChanged(paths.registry, compiled.source),
    writeIfChanged(paths.adminNav, generateAdminNavSource(adminNav)),
    writeIfChanged(paths.apiRegistry, generateApiRegistrySource(apiRegistry)),
    writeIfChanged(
      paths.blocksRegistry,
      generateBlocksRegistrySource(blocksRegistry),
    ),
    writeIfChanged(
      paths.apiConfig,
      generateApiConfigSource({ contentModules, frontendPlugins: inventory }),
    ),
    writeIfChanged(
      paths.contentRegistry,
      generateContentRegistrySource(contentRegistry),
    ),
    writeIfChanged(
      paths.packageMessages,
      generatePackageMessagesSource(packageMessages),
    ),
    writeIfChanged(
      paths.server,
      generateServerRegistrySource({
        pageCacheRoutes: pageCacheRouteTable(pageCacheRoutes),
        sitemapSources,
      }),
    ),
    removeLegacyGeneratedFiles(appRoot),
  ]);

  return {
    hostRoutes,
    i18n,
    pageCache,
    pageCacheRoutes,
    pluginRoutes: compiled.manifest,
  };
};

/**
 * Writes the app's `src/generated/*.gen.ts` registries once, outside Vite,
 * with the default host routes folder. The `vitnode` CLI runs it before
 * anything loads `src/vitnode.api.config.ts` - drizzle-kit included - because
 * that config imports `src/generated/api-config.gen.ts`, which a fresh app
 * does not have until Vite starts. Node only.
 *
 * @throws On the same configuration problems that fail `vite dev`, and when
 * the app still imports a registry from its old `src/*.gen.ts` path.
 */
export const writeGeneratedRegistries = async (
  appRoot: string,
): Promise<void> => {
  assertNoLegacyGeneratedImports(appRoot, ERROR_PREFIX);
  await writeGenerated(appRoot, { appRoot });
};

export interface VitNodePluginRoutesApi {
  /**
   * Whether the app's server entry wraps the server with `withPageCache`.
   * Without it, policies are resolved but nothing serves them.
   */
  pageCacheServed: () => boolean;
  /** Where cached HTML is kept, as far as the build can tell. */
  pageCacheStorage: () => null | ResolvedPageCacheConfig["storage"];
  routeReport: (htmlPaths: readonly string[]) => RouteReportEntry[];
}

const SERVER_ENTRY_FILES = [
  "server.ts",
  "server.tsx",
  "server.js",
  "server.mjs",
];

const serverEntryUses = (appRoot: string, name: string): boolean =>
  SERVER_ENTRY_FILES.some(entry => {
    const file = join(appRoot, "src", entry);

    return existsSync(file) && readFileSync(file, "utf8").includes(name);
  });

/**
 * Static files a host serves before the server entry runs, so they would
 * shadow what `withSeo` generates for the same URLs.
 */
const shadowedSeoAssets = (appRoot: string): string[] => {
  const publicDir = join(appRoot, "public");
  if (!existsSync(publicDir)) return [];

  return readdirSync(publicDir).filter(
    name => name === "robots.txt" || /^sitemap.*\.xml$/.test(name),
  );
};

/**
 * Identifies one build, so deployments sharing a cache never serve each other's
 * HTML. `VITNODE_BUILD_ID` at build time wins - a commit SHA, say.
 */
const newBuildId = (): string =>
  process.env.VITNODE_BUILD_ID ??
  `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;

/**
 * Generates the app's `src/generated/*.gen.ts` registries from the plugins configured in
 * `src/vitnode.config.ts` - plugin routes, API registry, AdminCP navigation and
 * content registry, widgets, package messages, page cache, sitemap sources
 * and plugin inventory - and regenerates them in `vite dev` when a plugin changes.
 *
 * Fails `vite dev` and `vite build` when plugin routes collide with each other
 * or the app's routes, translated route paths are invalid, or a public content
 * URL has no page.
 */
export const vitNodePluginRoutes = (
  options: VitNodePluginRoutesOptions,
): Plugin<VitNodePluginRoutesApi> => {
  const { appRoot } = options;
  const configPath = pathsFor(appRoot).config;
  const routesDir = hostRoutesConfigFor(appRoot, options.hostRoutesDir).dir;
  let discovered: DiscoveredRoutes | undefined;
  const buildId = newBuildId();

  return {
    api: {
      pageCacheServed: () => serverEntryUses(appRoot, "withPageCache"),
      pageCacheStorage: () =>
        discovered?.pageCache.enabled === true
          ? discovered.pageCache.storage
          : null,
      routeReport: htmlPaths => {
        if (discovered?.i18n === undefined) {
          throw new Error(
            `${ERROR_PREFIX} The route report needs the i18n configuration from ${relative(appRoot, configPath)}, and none was read.`,
          );
        }

        return buildRouteReport({
          ...discovered,
          htmlPaths,
          i18n: discovered.i18n,
        });
      },
    },

    config: async () => {
      assertNoLegacyGeneratedImports(appRoot, ERROR_PREFIX);
      discovered = await writeGenerated(appRoot, options);

      return {
        define: {
          "import.meta.env.VITNODE_BUILD_ID": JSON.stringify(buildId),
        },
      };
    },

    configResolved: resolved => {
      if (!serverEntryUses(appRoot, "withSeo")) return;
      const shadowed = shadowedSeoAssets(appRoot);
      if (shadowed.length === 0) return;

      resolved.logger.warn(
        `${ERROR_PREFIX} public/${shadowed.join(", public/")} is served as a static file before \`withSeo\` runs, so it replaces the generated one. Delete it to serve the generated file.`,
      );
    },

    configureServer: server => {
      let watched = new Set<string>([configPath]);

      const queue = createGenerationQueue(
        async () => {
          await writeGenerated(appRoot, options, files => {
            // The watcher is shared with Vite's module graph. Unwatching
            // another plugin's inputs here would silently break its HMR.
            const next = new Set([configPath, ...files]);
            const added = [...next].filter(file => !watched.has(file));
            watched = next;
            if (added.length) server.watcher.add(added);
          });
        },
        error => {
          server.config.logger.error(String(error));
        },
      );

      const isRelevant = (file: string, existenceOnly: boolean): boolean => {
        if (watched.has(file)) return true;
        if (!existenceOnly || routesDir === null) return false;

        return (
          file.startsWith(`${routesDir}${sep}`) && /\.[cm]?[jt]sx?$/.test(file)
        );
      };

      const onExistenceChange = (file: string) => {
        if (isRelevant(file, true)) queue.request();
      };

      server.watcher.add(configPath);
      queue.request();
      server.watcher.on("add", onExistenceChange);
      server.watcher.on("unlink", onExistenceChange);
      server.watcher.on("change", file => {
        if (isRelevant(file, false)) queue.request();
      });
    },
    name: "vitnode:plugin-routes",
  };
};
