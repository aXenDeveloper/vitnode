import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { ResultIssue } from "../json/result";
import type { PackageManager } from "./package-manager";
import type { PackageJson } from "./packages";
import type { Runtime } from "./runtime";

import { API_PACKAGE } from "../../../src/framework/plugin-routes/core";
import { CLI_CAPABILITIES, JSON_COMMANDS } from "../capabilities";
import { ConfigError } from "../errors";
import {
  arrayValue,
  findCalls,
  getProperty,
  listImports,
  objectArgument,
  parseSource,
  stringValue,
  unwrap,
} from "../generate/ast";
import { isPluginPackage } from "../plugins/discover";
import { workspacePackageDirs } from "../plugins/workspace";
import { toDisplayPath } from "../ui/format";
import { LOCKFILES, packageManagerNamed } from "./package-manager";
import { findPackageDir, findPackageRoot, readPackageJson } from "./packages";
import { findDrizzleConfig, findViteConfig, kindOf } from "./project";
import { owningWorkspace } from "./roots";

/**
 * How `create-vitnode-app` names the shapes of a project: one app with the API
 * mounted inside it, separate web and API apps, or only an API.
 */
export type ProjectMode = "apiMonorepo" | "onlyApi" | "singleApp";

export type DeployTarget = "bun" | "cloudflare" | "node";

/**
 * Whether a config lists a plugin. `unknown`: the config builds its list in a
 * way that cannot be read without running it.
 */
export type Registration =
  | "notApplicable"
  | "notRegistered"
  | "registered"
  | "unknown";

export interface ContextApp {
  /** `null` when no `vitnode.runtime` is declared. */
  declaredRuntime: null | Runtime;
  hasApi: boolean;
  hasWeb: boolean;
  name: null | string;
  ownsDatabase: boolean;
  path: string;
  /** Names only: a script's text may hold anything. */
  scripts: string[];
}

export interface ContextPackage {
  /** One entry per place that names it: a `package.json` can do it twice. */
  declared: { field: DependencyField; path: string; range: string }[];
  id: string;
  /** What `node_modules` holds for each of those folders, `null` when nothing. */
  installed: { path: string; version: null | string }[];
}

export interface ContextPlugin {
  id: string;
  /** Version in `node_modules` or in the workspace, `null` when not installed. */
  installedVersion: null | string;
  official: boolean;
  /** Folder of a workspace plugin, `null` for one from a registry. */
  path: null | string;
  registered: { api: Registration; web: Registration };
  source: "package" | "workspace";
}

export interface ProjectContext {
  apps: ContextApp[];
  /** What could not be decided, by field name. */
  ambiguous: string[];
  capabilities: readonly string[];
  cli: {
    jsonCommands: readonly string[];
    /** `false` when the running CLI is not the version the project installed. */
    matchesProject: boolean | null;
    version: string;
  };
  deployTarget: DeployTarget | null;
  lockfiles: string[];
  mode: null | ProjectMode;
  packageManager: null | PackageManager;
  /** The version in the `packageManager` field. */
  packageManagerVersion: null | string;
  packages: ContextPackage[];
  paths: {
    api: null | string;
    database: null | string;
    /** Where the CLI has to run: the nearest app or plugin. */
    current: string;
    web: null | string;
  };
  plugins: ContextPlugin[];
  /** Scripts of the project root, when it is not an app itself. */
  rootScripts: string[];
  runtime: null | Runtime;
  /** Several packages under one root. `create-vitnode-app --plugin` needs it. */
  workspace: boolean;
}

export interface ProjectInspection {
  context: ProjectContext;
  /** Absolute. For callers in this process - never part of the result. */
  root: string;
  warnings: ResultIssue[];
}

const OFFICIAL_SCOPE = "@vitnode/";

export const isOfficialPackage = (id: string): boolean =>
  id.startsWith(OFFICIAL_SCOPE);

const WRANGLER_CONFIGS = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"];

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

type DependencyField = (typeof DEPENDENCY_FIELDS)[number];

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const dependenciesOf = (
  manifest: null | PackageJson,
): { field: DependencyField; id: string; range: string }[] =>
  DEPENDENCY_FIELDS.flatMap(field =>
    Object.entries(manifest?.[field] ?? {})
      .filter(([, range]) => typeof range === "string")
      .map(([id, range]) => ({ field, id, range })),
  );

interface AppFolder {
  app: ContextApp;
  dir: string;
}

const describeApp = (root: string, dir: string): AppFolder | null => {
  const kind = kindOf(dir);
  if (kind !== "api" && kind !== "app") return null;
  const manifest = readPackageJson(dir);
  const hasApi = existsSync(join(dir, "src", "vitnode.api.config.ts"));
  const hasWeb = existsSync(join(dir, "src", "vitnode.config.ts"));
  // Another Vite app of the workspace is not a VitNode app.
  if (!hasApi && !hasWeb) return null;
  const runtime = manifest?.vitnode?.runtime;

  return {
    app: {
      declaredRuntime: runtime === "bun" || runtime === "node" ? runtime : null,
      hasApi,
      hasWeb: hasWeb && kind === "app",
      name: manifest?.name ?? null,
      ownsDatabase: hasApi && findDrizzleConfig(dir) !== null,
      path: toDisplayPath(relative(root, dir)) || ".",
      scripts: Object.keys(manifest?.scripts ?? {}).sort(byName),
    },
    dir,
  };
};

/** Nitro presets a `vite.config` names, as text: evaluating it would run it. */
const nitroPresets = (dir: string): Set<DeployTarget> => {
  const file = findViteConfig(dir);
  const targets = new Set<DeployTarget>();
  if (file === null) return targets;
  try {
    const { program } = parseSource(file, readFileSync(file, "utf8"));
    for (const call of findCalls(program, "nitro")) {
      const options = objectArgument(call);
      const preset =
        options === null ? null : stringValue(getProperty(options, "preset"));
      if (preset === "bun") targets.add("bun");
      if (preset?.startsWith("cloudflare")) targets.add("cloudflare");
      if (preset?.startsWith("node")) targets.add("node");
    }
  } catch {
    // An unreadable config is no evidence either way.
  }

  return targets;
};

/**
 * What the project is deployed to, from what it declares: a Wrangler config, a
 * literal Nitro preset, `vitnode.runtime`. Contradicting evidence is reported,
 * not resolved - and the package manager is never evidence.
 */
const deployTargetOf = (
  apps: readonly AppFolder[],
  runtime: null | Runtime,
): { ambiguous: boolean; target: DeployTarget | null } => {
  const evidence = new Set<DeployTarget>();
  for (const { dir } of apps) {
    if (WRANGLER_CONFIGS.some(file => existsSync(join(dir, file)))) {
      evidence.add("cloudflare");
    }
    for (const preset of nitroPresets(dir)) evidence.add(preset);
  }
  if (runtime === "bun") evidence.add("bun");
  // A Worker project also declares `node`: it is what `vitnode dev` runs on.
  if (runtime === "node" && evidence.size === 0) evidence.add("node");

  return evidence.size > 1
    ? { ambiguous: true, target: null }
    : { ambiguous: false, target: [...evidence][0] ?? null };
};

/**
 * The plugins a config passes to its builder, by package id, read from source.
 * `complete` is false when an entry is not a plain `importedFactory(...)` call.
 */
const registeredPlugins = (
  file: string,
  builder: "buildApiConfig" | "buildConfig",
  suffix: "/config" | "/config.api",
): null | { complete: boolean; ids: Set<string> } => {
  if (!existsSync(file)) return null;
  const ids = new Set<string>();
  try {
    const { program } = parseSource(file, readFileSync(file, "utf8"));
    const sources = new Map(
      listImports(program).flatMap(info =>
        info.locals.map(({ local }) => [local, info.source] as const),
      ),
    );
    const [call] = findCalls(program, builder);
    const options = call === undefined ? null : objectArgument(call);
    if (options === null) return { complete: false, ids };
    const property = getProperty(options, "plugins");
    // A spread can bring its own `plugins`. The last one in the object wins.
    const hasSpread = options.properties
      .slice(property === null ? 0 : options.properties.indexOf(property) + 1)
      .some(entry => entry.type === "SpreadElement");
    if (property === null || hasSpread) return { complete: !hasSpread, ids };
    const list = arrayValue(property);
    if (list === null) return { complete: false, ids };

    let complete = true;
    for (const element of list.elements) {
      if (element === null) continue;
      const value = element.type === "SpreadElement" ? null : unwrap(element);
      const source =
        value?.type === "CallExpression" && value.callee.type === "Identifier"
          ? sources.get(value.callee.name)
          : undefined;
      if (source?.endsWith(suffix)) ids.add(source.slice(0, -suffix.length));
      else complete = false;
    }

    return { complete, ids };
  } catch {
    return { complete: false, ids };
  }
};

const registrationIn = (
  configs: readonly (null | { complete: boolean; ids: Set<string> })[],
  id: string,
): Registration => {
  const found = configs.filter(config => config !== null);
  if (found.length === 0) return "notApplicable";
  if (found.some(({ ids }) => ids.has(id))) return "registered";

  return found.every(({ complete }) => complete) ? "notRegistered" : "unknown";
};

/** A workspace plugin, including one that only has an API half. */
const isLocalPlugin = (dir: string): boolean =>
  isPluginPackage(dir) ||
  (existsSync(join(dir, "src", "config.api.ts")) &&
    kindOf(dir) !== "app" &&
    kindOf(dir) !== "api" &&
    dependenciesOf(readPackageJson(dir)).some(({ id }) => id === API_PACKAGE));

const hasPluginConfig = (dir: string): boolean =>
  existsSync(join(dir, "dist", "src", "config.api.js")) ||
  existsSync(join(dir, "dist", "src", "config.js"));

const detectManager = (
  root: string,
  manifest: null | PackageJson,
  warnings: ResultIssue[],
): {
  ambiguous: boolean;
  lockfiles: string[];
  manager: null | PackageManager;
  version: null | string;
} => {
  const present = LOCKFILES.filter(([file]) => existsSync(join(root, file)));
  const lockfiles = present.map(([file]) => file);
  const managers = new Set(present.map(([, manager]) => manager));
  const [name = "", version] = (manifest?.packageManager ?? "").split("@");
  const declared = packageManagerNamed(name);

  if (declared !== undefined) {
    if (managers.size > 0 && (managers.size > 1 || !managers.has(declared))) {
      warnings.push({
        code: "project.lockfile_mismatch",
        details: lockfiles,
        message: `package.json declares ${declared}, but the project also has lockfiles of another package manager.`,
        nextStep: `Keep the lockfile of ${declared} and delete the others once you have checked that nobody uses them.`,
        path: "package.json",
      });
    }

    return {
      ambiguous: false,
      lockfiles,
      manager: declared,
      version: version?.split("+")[0] ?? null,
    };
  }
  if (managers.size > 1) {
    warnings.push({
      code: "project.package_manager_ambiguous",
      details: lockfiles,
      message:
        "The project has lockfiles of several package managers and no packageManager field.",
      nextStep:
        "Set packageManager in the root package.json, then delete the other lockfiles.",
      path: "package.json",
    });

    return { ambiguous: true, lockfiles, manager: null, version: null };
  }

  return {
    ambiguous: false,
    lockfiles,
    manager: [...managers][0] ?? null,
    version: null,
  };
};

const pickPath = (
  candidates: readonly AppFolder[],
  packageRoot: string,
): { ambiguous: boolean; path: null | string } => {
  const nearest = candidates.find(({ dir }) => dir === packageRoot);
  if (nearest !== undefined)
    return { ambiguous: false, path: nearest.app.path };

  return candidates.length > 1
    ? { ambiguous: true, path: null }
    : { ambiguous: false, path: candidates[0]?.app.path ?? null };
};

/**
 * What the project around `cwd` is made of, from its files alone.
 *
 * Reads manifests, lockfile names and config sources. It never imports the
 * project's configuration, starts a process, opens a connection or uses the
 * network, so it works before the first install and on a project that does not
 * start.
 *
 * @throws {ConfigError} when there is no VitNode app or plugin around `cwd`.
 */
export const inspectProject = (
  cwd: string,
  cliVersion: string,
): ProjectInspection => {
  const packageRoot = findPackageRoot(cwd);
  if (packageRoot === null) {
    throw new ConfigError(`No package.json found in ${cwd} or above it.`, {
      code: "project.not_found",
      hint: "Run VitNode commands from inside a VitNode app or plugin.",
    });
  }

  const warnings: ResultIssue[] = [];
  const ambiguous: string[] = [];
  const workspaceRoot = owningWorkspace(packageRoot);
  const root = workspaceRoot ?? packageRoot;
  const show = (dir: string) => toDisplayPath(relative(root, dir)) || ".";
  const dirs = [
    ...new Set([
      root,
      ...(workspaceRoot === null ? [] : workspacePackageDirs(workspaceRoot)),
    ]),
  ];
  for (const dir of dirs) {
    if (readPackageJson(dir) !== null) continue;
    warnings.push({
      code: "project.manifest_invalid",
      message: "package.json is not valid JSON, so this package was skipped.",
      nextStep: "Fix the file, then run the command again.",
      path: show(join(dir, "package.json")),
    });
  }

  const folders = dirs
    .map(dir => describeApp(root, dir))
    .filter(folder => folder !== null);
  const localPlugins = dirs.filter(isLocalPlugin);
  if (folders.length === 0 && localPlugins.length === 0) {
    throw new ConfigError("This is not a VitNode app or plugin.", {
      code: "project.not_vitnode",
      details: [
        "An app has src/vitnode.config.ts, an API has src/vitnode.api.config.ts,",
        "and a plugin depends on @vitnode/core and has src/config.tsx.",
      ],
      hint: "Run the command inside a VitNode app, plugin or workspace.",
    });
  }

  const web = folders.filter(({ app }) => app.hasWeb);
  const apis = folders.filter(({ app }) => app.hasApi && !app.hasWeb);
  const mounted = folders.filter(({ app }) => app.hasApi && app.hasWeb);
  const mode: null | ProjectMode =
    apis.length > 0
      ? web.length > 0
        ? "apiMonorepo"
        : "onlyApi"
      : mounted.length > 0
        ? "singleApp"
        : null;

  const choose = (field: string, candidates: readonly AppFolder[]) => {
    const picked = pickPath(candidates, packageRoot);
    if (picked.ambiguous) {
      ambiguous.push(field);
      warnings.push({
        code: "project.app_ambiguous",
        details: candidates.map(({ app }) => app.path),
        message: `Several apps match paths.${field.replace("paths.", "")}.`,
        nextStep: "Run the command inside the app you mean.",
      });
    }

    return picked.path;
  };

  const rootManifest = readPackageJson(root);
  const manager = detectManager(root, rootManifest, warnings);
  if (manager.ambiguous) ambiguous.push("packageManager");

  const runtimes = new Set(
    folders
      .map(({ app }) => app.declaredRuntime)
      .filter(runtime => runtime !== null),
  );
  const runtime = runtimes.size === 1 ? ([...runtimes][0] ?? null) : null;
  if (runtimes.size > 1) {
    ambiguous.push("runtime");
    warnings.push({
      code: "project.runtime_ambiguous",
      details: folders.map(
        ({ app }) => `${app.path}: ${app.declaredRuntime ?? "not declared"}`,
      ),
      message: "The apps declare different runtimes.",
      nextStep: "Read each app's own runtime in data.apps.",
    });
  }
  const deploy = deployTargetOf(folders, runtime);
  if (deploy.ambiguous) {
    ambiguous.push("deployTarget");
    warnings.push({
      code: "project.deploy_target_ambiguous",
      message: "The project has configuration for more than one deploy target.",
      nextStep:
        "Ask which one runs in production before you change deployment files.",
    });
  }

  const packages = new Map<string, ContextPackage>();
  for (const dir of dirs) {
    const manifest = readPackageJson(dir);
    if (manifest === null) continue;
    for (const { field, id, range } of dependenciesOf(manifest)) {
      if (!isOfficialPackage(id)) continue;
      const entry = packages.get(id) ?? { declared: [], id, installed: [] };
      entry.declared.push({ field, path: show(dir), range });
      packages.set(id, entry);
      if (entry.installed.some(({ path }) => path === show(dir))) continue;
      const installedDir = findPackageDir(dir, id);
      entry.installed.push({
        path: show(dir),
        version:
          installedDir === null
            ? null
            : (readPackageJson(installedDir)?.version ?? null),
      });
    }
  }

  const webConfigs = folders.map(({ dir }) =>
    registeredPlugins(
      join(dir, "src", "vitnode.config.ts"),
      "buildConfig",
      "/config",
    ),
  );
  const apiConfigs = folders.map(({ dir }) =>
    registeredPlugins(
      join(dir, "src", "vitnode.api.config.ts"),
      "buildApiConfig",
      "/config.api",
    ),
  );
  const registeredIds = [...webConfigs, ...apiConfigs].flatMap(config => [
    ...(config?.ids ?? []),
  ]);
  const plugins = new Map<string, ContextPlugin>();
  const addPlugin = (id: string, dir: null | string, local: boolean) => {
    if (plugins.has(id)) return;
    plugins.set(id, {
      id,
      installedVersion:
        dir === null ? null : (readPackageJson(dir)?.version ?? null),
      official: isOfficialPackage(id),
      path: local && dir !== null ? show(dir) : null,
      registered: {
        api: registrationIn(apiConfigs, id),
        web: registrationIn(webConfigs, id),
      },
      source: local ? "workspace" : "package",
    });
  };
  for (const dir of localPlugins) {
    addPlugin(readPackageJson(dir)?.name ?? show(dir), dir, true);
  }
  const installedFrom = (id: string) =>
    folders
      .map(({ dir }) => findPackageDir(dir, id))
      .find(dir => dir !== null) ?? null;
  for (const id of registeredIds) addPlugin(id, installedFrom(id), false);
  for (const { dir } of folders) {
    for (const { id } of dependenciesOf(readPackageJson(dir))) {
      const installed = plugins.has(id) ? null : findPackageDir(dir, id);
      if (
        installed !== null &&
        hasPluginConfig(installed) &&
        isPluginPackage(installed)
      ) {
        addPlugin(id, installed, false);
      }
    }
  }

  for (const { id, installed } of packages.values()) {
    const versions = new Set(installed.map(({ version }) => version));
    versions.delete(null);
    if (versions.size < 2) continue;
    warnings.push({
      code: "project.versions_differ",
      details: installed.map(
        ({ path, version }) => `${path}: ${version ?? "not installed"}`,
      ),
      message: `Several versions of ${id} are installed.`,
      nextStep:
        "Declare the same version in every package.json listed, then install again.",
    });
  }

  const uninstalled = [...packages.values()].filter(({ installed }) =>
    installed.some(({ version }) => version === null),
  );
  if (uninstalled.length > 0) {
    warnings.push({
      code: "project.dependencies_missing",
      details: uninstalled.map(({ id }) => id),
      message: "Some VitNode packages are declared but not installed.",
      nextStep: "Install the project's dependencies with its package manager.",
    });
  }

  const apiVersions = new Set(
    packages.get(API_PACKAGE)?.installed.map(({ version }) => version) ?? [],
  );

  return {
    context: {
      mode,
      workspace: workspaceRoot !== null,
      packageManager: manager.manager,
      packageManagerVersion: manager.version,
      lockfiles: manager.lockfiles,
      runtime,
      deployTarget: deploy.target,
      paths: {
        api: choose("paths.api", mode === "singleApp" ? mounted : apis),
        database: choose(
          "paths.database",
          folders.filter(({ app }) => app.ownsDatabase),
        ),
        current: show(packageRoot),
        web: choose("paths.web", web),
      },
      ambiguous,
      apps: folders
        .map(({ app }) => app)
        .sort((a, b) => byName(a.path, b.path)),
      rootScripts: folders.some(({ dir }) => dir === root)
        ? []
        : Object.keys(rootManifest?.scripts ?? {}).sort(byName),
      packages: [...packages.values()].sort((a, b) => byName(a.id, b.id)),
      plugins: [...plugins.values()].sort((a, b) => byName(a.id, b.id)),
      cli: {
        version: cliVersion,
        matchesProject:
          apiVersions.size === 0 || apiVersions.has(null)
            ? null
            : apiVersions.size === 1 && apiVersions.has(cliVersion),
        jsonCommands: JSON_COMMANDS,
      },
      capabilities: CLI_CAPABILITIES,
    },
    root,
    warnings,
  };
};
