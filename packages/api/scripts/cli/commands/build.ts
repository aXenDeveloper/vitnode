import { existsSync } from "node:fs";
import { join } from "node:path";

import type { AppBuildOptions } from "../builder/app-build";
import type { LoadTsdown, StepRunner } from "../builder/compiler-build";
import type { MeasuredFile } from "../builder/output-files";
import type { BuildRouteReport } from "../builder/routes";
import type { CommandContext, Env, OutputOptions } from "../context";
import type { Project } from "../project/project";
import type { Ui } from "../ui/ui";

import { assertAdminPoliciesForBuild } from "../builder/admin-policies";
import { analyzeChunks } from "../builder/analysis";
import { runAppBuild } from "../builder/app-build";
import {
  listOutput,
  prepareManifestStep,
  prepareRegistryStep,
  runApiBuild,
  runPackageBuild,
} from "../builder/compiler-build";
import { createPackageOwner } from "../builder/package-owner";
import {
  renderAnalysis,
  renderComparison,
  renderOutput,
  renderRoutes,
  renderWarnings,
} from "../builder/report";
import {
  compareSnapshots,
  createSnapshot,
  readSnapshot,
  snapshotPathFor,
  writeSnapshot,
} from "../builder/snapshot";
import { collectWarnings } from "../builder/warnings";
import { errorMessage, EXIT_CODE } from "../errors";
import { isPluginPackage } from "../plugins/discover";
import { detectPackageManager } from "../project/package-manager";
import { readPackageJson } from "../project/packages";
import { detectProject } from "../project/project";
import { detectRuntime } from "../project/runtime";
import { formatDuration, plural } from "../ui/format";

export interface BuildOptions extends OutputOptions {
  analyze?: boolean;
}

export interface BuildDeps {
  appBuild?: Partial<Pick<AppBuildOptions, "captureOutput" | "loadVite">>;
  /** Replaces the AdminCP policy check that runs before an app or API build. */
  checkAdminPolicies?: (cwd: string) => Promise<void>;
  loadTsdown?: LoadTsdown;
  now?: () => number;
  runStep?: StepRunner;
}

/**
 * Runs a reporting step that must never fail the build it reports on: a
 * corrupt snapshot or an analyzer surprise costs one section, not the build.
 */
const safely = <T>(ui: Ui, what: string, run: () => T): T | undefined => {
  try {
    return run();
  } catch (error) {
    ui.line();
    ui.note(`${what} skipped: ${errorMessage(error)}`);

    return undefined;
  }
};

const compareWithPrevious = (
  ui: Ui,
  project: Project,
  files: readonly MeasuredFile[],
) => {
  const path = snapshotPathFor(project.root);
  const previous = readSnapshot(path);
  const current = createSnapshot(files);

  if (previous.status === "ok")
    renderComparison(ui, compareSnapshots(previous.snapshot, current));
  if (previous.status === "corrupt") {
    ui.line();
    ui.note(
      "The previous build's size snapshot was unreadable - comparing from the next build on.",
    );
  }

  writeSnapshot(path, current);
};

const reportAppBuild = (
  ui: Ui,
  project: Project,
  files: readonly MeasuredFile[],
  {
    analyze,
    bundlerWarnings,
    reportRoutes,
  }: {
    analyze: boolean;
    bundlerWarnings: readonly string[];
    reportRoutes: (() => BuildRouteReport) | null;
  },
) => {
  const analyses = analyze
    ? safely(ui, "Bundle analysis", () =>
        analyzeChunks(files, { owner: createPackageOwner(project.root) }),
      )
    : undefined;

  ui.section("Output");
  renderOutput(ui, files, { brotli: analyze });

  safely(ui, "Bundle comparison", () => {
    compareWithPrevious(ui, project, files);
  });

  if (analyze && analyses !== undefined) renderAnalysis(ui, analyses);

  renderWarnings(ui, collectWarnings(files, analyses ?? []));

  if (bundlerWarnings.length > 0 && !ui.verbose) {
    ui.line();
    ui.note(
      `${plural(bundlerWarnings.length, "bundler warning")} hidden - run with --verbose to see them.`,
    );
  }

  if (reportRoutes !== null) {
    safely(ui, "Route summary", () => {
      renderRoutes(ui, reportRoutes());
    });
  }
};

const startCommand = (project: Project, env: Env): string => {
  const packageManager = detectPackageManager(project.root, env);

  return packageManager === undefined ||
    readPackageJson(project.root)?.scripts?.start === undefined
    ? "vitnode start"
    : `${packageManager} start`;
};

/**
 * The command that runs a Cloudflare Worker build locally, or `undefined` for
 * a build Nitro made for Node: a Worker build writes a Wrangler config next to
 * its entry, and `vitnode start` cannot serve it.
 */
const workerPreviewCommand = (
  project: Project,
  env: Env,
): string | undefined => {
  if (!existsSync(join(project.root, ".output", "server", "wrangler.json"))) {
    return undefined;
  }
  const packageManager = detectPackageManager(project.root, env);
  const scripts = readPackageJson(project.root)?.scripts ?? {};
  // An app that builds for Node too keeps `preview` for that and names the
  // Worker's own `preview:cloudflare`.
  const script = ["preview:cloudflare", "preview"].find(
    name => scripts[name] !== undefined,
  );
  if (packageManager !== undefined && script !== undefined) {
    return packageManager === "npm"
      ? `npm run ${script}`
      : `${packageManager} ${script}`;
  }

  return "wrangler dev";
};

export const runBuildCommand = async (
  { cwd, env, ui }: CommandContext,
  options: BuildOptions,
  deps: BuildDeps = {},
): Promise<number> => {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const project = detectProject(cwd);
  const analyze = options.analyze === true;

  if (project.kind === "package") {
    ui.header(`Building ${project.name}`);
    if (isPluginPackage(project.root)) prepareRegistryStep(project, ui);
    prepareManifestStep(project, ui);
    await runPackageBuild({
      loadTsdown: deps.loadTsdown,
      project,
      runStep: deps.runStep,
      ui,
    });
  } else if (
    project.kind === "api" &&
    detectRuntime(project.root, env) === "bun"
  ) {
    await (deps.checkAdminPolicies ?? assertAdminPoliciesForBuild)(
      project.root,
    );
    // Bun runs the TypeScript entry as it is: there is no output to produce,
    // and `vitnode start` runs `src/index.ts` directly.
    ui.header("Production build");
    ui.success("Nothing to compile - Bun runs src/index.ts directly");
  } else if (project.kind === "api") {
    ui.header("Production build");
    await (deps.checkAdminPolicies ?? assertAdminPoliciesForBuild)(
      project.root,
    );
    await runApiBuild({
      loadTsdown: deps.loadTsdown,
      project,
      runStep: deps.runStep,
      ui,
    });
    ui.section("Output");
    renderOutput(ui, listOutput(project, "dist"), { brotli: false });
  } else {
    ui.header("Production build");
    await (deps.checkAdminPolicies ?? assertAdminPoliciesForBuild)(
      project.root,
    );
    const result = await runAppBuild({
      analyze,
      project,
      ui,
      ...deps.appBuild,
    });
    reportAppBuild(ui, project, result.files, {
      analyze,
      bundlerWarnings: result.bundlerWarnings,
      reportRoutes: result.reportRoutes,
    });
  }

  ui.line();
  ui.success(`Built in ${formatDuration(now() - startedAt)}`);
  const worker =
    project.kind === "package" ? undefined : workerPreviewCommand(project, env);
  if (worker) {
    ui.note(
      `Run ${ui.colors.command(worker)} to run the Cloudflare Worker locally.`,
    );
  } else if (project.kind !== "package") {
    ui.note(
      `Run ${ui.colors.command(startCommand(project, env))} to serve it.`,
    );
  }
  ui.line();

  return EXIT_CODE.ok;
};
