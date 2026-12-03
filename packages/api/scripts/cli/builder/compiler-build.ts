import { mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { Project } from "../project/project";
import type { TaskHandle, Ui } from "../ui/ui";
import type { MeasuredFile } from "./output-files";
import type { TsdownApi } from "./package-build";

import { writePluginApiRegistry } from "../../write-plugin-api-registry";
import {
  definesPlugin,
  writePluginManifest,
} from "../../write-plugin-manifest";
import { ConfigError, errorMessage, RuntimeError } from "../errors";
import { importFromProject, resolveBin } from "../project/packages";
import { runProcess } from "../project/processes";
import { captureProcessOutput } from "../ui/capture-output";
import { formatDuration, toDisplayPath } from "../ui/format";
import { apiTsdownConfig, apiTypeCheckStep } from "./api-build";
import {
  declarationsStagingDir,
  declarationsStep,
  readPathAliases,
  syncDeclarations,
} from "./declarations";
import { createPackageLogger, packageTsdownConfig } from "./package-build";

export interface CompilerStep {
  args: string[];
  /** The package whose executable runs this step, e.g. `typescript`. */
  bin: { name: string; package: string };
  label: string;
}

export type StepRunner = (
  step: CompilerStep,
  project: Project,
) => Promise<{ code: number; output: string }>;

export const runStepWithNode: StepRunner = async (step, project) =>
  runProcess({
    args: [
      resolveBin(project.root, step.bin.package, step.bin.name),
      ...step.args,
    ],
    capture: true,
    command: process.execPath,
    cwd: project.root,
  });

/** Ends a step's task, failing the build with the tool's output when it failed. */
const finishStep = (
  ui: Ui,
  task: TaskHandle,
  step: CompilerStep,
  { code, output }: { code: number; output: string },
  detail?: string,
) => {
  if (ui.verbose && output.trim() !== "") ui.line(output.trimEnd());

  if (code !== 0) {
    task.fail();
    throw new RuntimeError(
      `Build failed: ${step.bin.name} exited with code ${String(code)}`,
      {
        output: ui.verbose ? undefined : output,
      },
    );
  }
  task.succeed(undefined, detail);
};

export type LoadTsdown = (root: string) => Promise<TsdownApi>;

export const loadProjectTsdown: LoadTsdown = async root =>
  importFromProject<TsdownApi>(root, "tsdown");

/**
 * Compiles with tsdown while `check` - a `tsc` run - goes on next to it.
 *
 * Both have to pass. They run at the same time, because neither needs the
 * other's output; `tsc` is awaited even when compiling fails, so it is never
 * left running.
 */
const compileAndCheck = async ({
  check,
  compile: runCompile,
  project,
  runStep,
  subject,
  ui,
}: {
  check: CompilerStep;
  compile: (logger: ReturnType<typeof createPackageLogger>) => Promise<unknown>;
  project: Project;
  runStep: StepRunner;
  /** What is being compiled, for the error: "the package", "the API". */
  subject: string;
  ui: Ui;
}): Promise<void> => {
  const startedAt = Date.now();
  const typeCheck = runStep(check, project).then(result => ({
    ...result,
    duration: Date.now() - startedAt,
  }));
  const warnings: string[] = [];
  const logger = createPackageLogger((type, message) => {
    if (type !== "info") warnings.push(message);
  });

  const compile = ui.task("Compiling sources");
  // Anything tsdown or a plugin prints straight to the console is held back,
  // and shown with the error if the build fails.
  const capture = ui.verbose ? null : captureProcessOutput();
  try {
    await runCompile(logger);
  } catch (error) {
    const captured = capture?.restore() ?? "";
    compile.fail();
    await typeCheck.catch(() => undefined);
    throw new RuntimeError(
      `Build failed: tsdown could not compile ${subject}`,
      {
        cause: error,
        output: [captured.trimEnd(), ...warnings, errorMessage(error)]
          .filter(text => text !== "")
          .join("\n"),
      },
    );
  }
  const captured = capture?.restore() ?? "";
  compile.succeed();

  const checked = await typeCheck;
  finishStep(
    ui,
    ui.task(check.label),
    check,
    checked,
    formatDuration(checked.duration),
  );

  if (warnings.length > 0) {
    ui.line();
    warnings.forEach(warning => {
      ui.warning(warning);
    });
  }
  if (ui.verbose && captured.trim() !== "") ui.line(captured.trimEnd());
};

/**
 * A standalone API app's build for Node: tsdown compiles `src` into `dist`
 * with the `@/` aliases resolved, while `tsc` checks the types.
 */
export const runApiBuild = async ({
  loadTsdown = loadProjectTsdown,
  project,
  runStep = runStepWithNode,
  ui,
}: {
  loadTsdown?: LoadTsdown;
  project: Project;
  runStep?: StepRunner;
  ui: Ui;
}): Promise<void> => {
  const tsdown = await loadTsdown(project.root);

  await compileAndCheck({
    check: apiTypeCheckStep(),
    compile: async logger =>
      tsdown.build(apiTsdownConfig({ logger, root: project.root })),
    project,
    runStep,
    subject: "the API",
    ui,
  });
};

/**
 * A plugin package's build: tsdown compiles `src` into `dist/src`, while one
 * `tsc` program checks the types and emits the declarations.
 *
 * Both have to pass. They run at the same time, because neither needs the
 * other's output; `tsc` is awaited even when compiling fails, so it is never
 * left running. Declarations reach `dist/src` only after `tsc` passed
 * (`syncDeclarations`) - a build that fails on a type error leaves the ones
 * from the last good build in place.
 */
export const runPackageBuild = async ({
  loadTsdown = loadProjectTsdown,
  project,
  runStep = runStepWithNode,
  ui,
}: {
  loadTsdown?: LoadTsdown;
  project: Project;
  runStep?: StepRunner;
  ui: Ui;
}): Promise<void> => {
  const tsdown = await loadTsdown(project.root);
  const staging = declarationsStagingDir(project.root);
  mkdirSync(staging, { recursive: true });

  await compileAndCheck({
    check: declarationsStep({ staging }),
    compile: async logger =>
      tsdown.build(
        packageTsdownConfig({ logger, mode: "build", root: project.root }),
      ),
    project,
    runStep,
    subject: "the package",
    ui,
  });
  syncDeclarations({
    aliases: readPathAliases(project.root),
    root: project.root,
    staging,
  });
};

/** Writes `types/api-registry.gen.d.ts` before `tsc` needs it. */
export const prepareRegistryStep = (project: Project, ui: Ui) => {
  if (writePluginApiRegistry(project.root)) {
    ui.success("API registry generated");
  }
};

export const prepareManifestStep = (project: Project, ui: Ui) => {
  if (!definesPlugin(project.root)) return;

  try {
    writePluginManifest(project.root);
  } catch (error) {
    throw new ConfigError(errorMessage(error), { cause: error });
  }
  ui.success("Plugin manifest generated");
};

/** Every file under `dir`, as measured output, for the compiler builds. */
export const listOutput = (project: Project, dir: string): MeasuredFile[] => {
  const root = join(project.root, dir);
  const files: MeasuredFile[] = [];

  const walk = (current: string) => {
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(current, entry);
      const stats = statSync(path);
      if (stats.isDirectory()) {
        walk(path);
        continue;
      }
      if (entry.endsWith(".map")) continue;

      const fileName = toDisplayPath(relative(root, path));
      files.push({
        absolutePath: path,
        brotli: null,
        category: "server",
        consumer: "server",
        displayPath: toDisplayPath(relative(project.root, path)),
        environment: "dist",
        fileName,
        gzip: null,
        isEntry: fileName === "index.js" || fileName === "src/index.js",
        key: `dist:${fileName}`,
        modules: [],
        size: stats.size,
        type: "chunk",
      });
    }
  };

  walk(root);

  return files;
};
