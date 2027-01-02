import { join } from "node:path";

import type { CommandContext, OutputOptions } from "../context";
import type { DatabaseServices } from "../db/database";
import type { ViteDevApi } from "../dev/vite-dev";
import type { LoadConfiguredPluginIds } from "../plugins/discover";
import type { ProcessGroup } from "../project/processes";
import type { Project } from "../project/project";

import { writePluginApiRegistry } from "../../write-plugin-api-registry";
import {
  definesPlugin,
  watchPluginManifest,
  writePluginManifest,
} from "../../write-plugin-manifest";
import { declarationsStagingDir } from "../builder/declarations";
import { createDatabaseServices } from "../db/database";
import { prepareDevelopmentDatabase } from "../db/prepare";
import { openUrl } from "../dev/open-url";
import { runViteDev } from "../dev/vite-dev";
import {
  apiWatchers,
  packageWatchers,
  runWatchers,
  toProcess,
} from "../dev/watchers";
import { ConfigError, errorMessage } from "../errors";
import { pluginParents } from "../feature/folders";
import { prepareFeaturePackages } from "../feature/packages";
import { loadConfiguredPluginIds } from "../plugins/discover";
import { resolveFromProject } from "../project/packages";
import { detectProject } from "../project/project";
import { detectRuntime } from "../project/runtime";
import { plural } from "../ui/format";
import { displayHost, parsePort } from "./start";

export interface DevOptions extends OutputOptions {
  /**
   * `false` with `--no-db-prepare`: skip the database bootstrap, because the
   * workspace's `dev` already waited for `db:prepare`.
   */
  dbPrepare?: boolean;
  host?: boolean | string;
  port?: string;
  /** `false` with `--no-typecheck`: a plugin package runs without `tsc --watch`. */
  typecheck?: boolean;
}

export interface DevDeps {
  database?: (root: string) => DatabaseServices;
  group?: Pick<ProcessGroup, "firstExit" | "spawn" | "stop">;
  loadIds?: LoadConfiguredPluginIds;
  loadVite?: () => Promise<ViteDevApi>;
  openUrl?: (url: string) => void;
}

const apiHost = (host: DevOptions["host"]): string | undefined =>
  host === true ? "0.0.0.0" : host === false ? undefined : host;

/**
 * Whether a plugin package's `vitnode dev` runs `tsc --watch` next to tsdown.
 *
 * On unless `--no-typecheck` is passed or `VITNODE_DEV_TYPECHECK` is `0` or
 * `false` - the variable reaches every package a workspace's `dev` starts,
 * where a flag would have to be added to each script.
 */
const devTypecheckEnabled = (
  options: Pick<DevOptions, "typecheck">,
  env: NodeJS.ProcessEnv,
): boolean =>
  options.typecheck !== false &&
  !["0", "false"].includes(
    (env.VITNODE_DEV_TYPECHECK ?? "").trim().toLowerCase(),
  );

/** Whether `vitnode dev` should prepare this project's database first. */
const ownsDatabase = (project: Project) =>
  project.drizzleConfig !== null && project.hasApi;

const watchManifest = (root: string, ui: CommandContext["ui"]) => {
  let inputs: string[];
  try {
    inputs = writePluginManifest(root).inputs;
  } catch (error) {
    throw new ConfigError(errorMessage(error), { cause: error });
  }
  ui.success("Plugin manifest generated");

  return watchPluginManifest({
    inputs,
    onChange: () => {
      ui.success("Plugin manifest regenerated from package.json");
    },
    onError: error => {
      ui.error(errorMessage(error));
    },
    root,
  });
};

/**
 * `vitnode dev` - the development environment for whatever this folder is.
 *
 * - An app: database bootstrap (when it owns the schema), then Vite.
 * - An API: database bootstrap, then `tsx watch` (`bun --watch` on Bun).
 *   `--no-db-prepare` skips the bootstrap in both, for a workspace whose root
 *   `dev` runs `db:prepare` once before any of them starts.
 * - A plugin package: tsdown and `tsc` in watch mode, so the apps importing
 *   its `dist` reload as it changes.
 *   `--no-typecheck` (or `VITNODE_DEV_TYPECHECK=0`) leaves `tsc` out.
 */
export const runDevCommand = async (
  context: CommandContext,
  options: DevOptions,
  deps: DevDeps = {},
): Promise<number> => {
  const { env, platform, signals, ui } = context;
  const project = detectProject(context.cwd);

  if (project.kind === "package") {
    ui.header(`Plugin development - ${project.name}`);
    // The runner loads tsdown from the package; a missing install is a
    // configuration error here, not a watcher crashing a moment later.
    resolveFromProject(project.root, "tsdown");
    if (writePluginApiRegistry(project.root))
      ui.success("API registry generated");
    const manifest = definesPlugin(project.root)
      ? watchManifest(project.root, ui)
      : null;
    const typecheck = devTypecheckEnabled(options, env);
    // `tsc --watch` and the runner meet here: one writes, the other copies.
    const staging = declarationsStagingDir(project.root);
    ui.info(
      "Watching sources - apps using this plugin reload as dist/ changes",
    );
    if (!typecheck)
      ui.note(
        "Type checking is off - your editor and `vitnode build` still report type errors",
      );
    ui.line();

    try {
      return await runWatchers({
        group: deps.group,
        processes: packageWatchers({ staging, typecheck }).map(watcher =>
          toProcess(project, watcher),
        ),
        signals,
        ui,
      });
    } finally {
      manifest?.close();
    }
  }

  ui.header("Development");
  await prepareFeaturePackages(context);

  const database = (deps.database ?? createDatabaseServices)(project.root);
  // The same loader the app's Vite plugin uses, so a broken plugin list fails
  // here with a message instead of halfway through the server start.
  const plugins =
    project.kind === "app"
      ? await ui.runTask("Loading configuration", async () =>
          (deps.loadIds ?? loadConfiguredPluginIds)(project.root),
        )
      : null;

  if (ownsDatabase(project)) {
    // A workspace that already ran `db:prepare` before starting its `dev`
    // tasks says so, and the bootstrap is not repeated in every app.
    if (options.dbPrepare === false) {
      ui.note("Database bootstrap skipped - the workspace ran db:prepare");
    } else {
      await prepareDevelopmentDatabase(ui, database);
    }
  }
  if (plugins !== null)
    ui.success(`${plural(plugins.length, "plugin")} loaded`);

  if (project.kind === "api") {
    // The API reads PORT itself, so `--port` reaches it the same way.
    const port = parsePort(options.port ?? env.PORT, 8000);
    const host = apiHost(options.host) ?? env.HOST;
    const runtime = detectRuntime(project.root, env);
    ui.line();
    ui.keyValue([
      [
        "API",
        ui.colors.command(`http://${displayHost(host)}:${String(port)}/api`),
      ],
      [
        "Runtime",
        ui.colors.muted(
          runtime === "bun" ? "Bun (--watch)" : "Node (tsx watch)",
        ),
      ],
    ]);
    ui.rule();

    return runWatchers({
      group: deps.group,
      processes: apiWatchers(runtime).map(watcher =>
        toProcess(project, watcher, {
          env: {
            ...env,
            // `tsx watch` and `bun --watch` set no `NODE_ENV`, unlike Vite in
            // an app. Without it the API runs as in production - rate
            // limiter included - while being developed.
            NODE_ENV: env.NODE_ENV ?? "development",
            PORT: String(port),
            ...(host === undefined ? {} : { HOST: host }),
          },
          runtime,
        }),
      ),
      signals,
      ui,
    });
  }

  return runViteDev({
    env,
    features: {
      folders: pluginParents(project.root).map(dir => join(dir, "plugins")),
      prepare: async () => prepareFeaturePackages(context),
    },
    host: options.host,
    loadVite: deps.loadVite,
    openUrl:
      deps.openUrl ??
      (url => {
        openUrl(url, platform);
      }),
    port:
      options.port === undefined && env.PORT === undefined
        ? undefined
        : parsePort(options.port ?? env.PORT, 3000),
    project,
    signals,
    ui,
  });
};
