import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { RunProcessOptions, SignalSource } from "../project/processes";
import type { Project } from "../project/project";
import type { Runtime } from "../project/runtime";
import type { Ui } from "../ui/ui";

import { declarationsStep } from "../builder/declarations";
import { EXIT_CODE, RuntimeError } from "../errors";
import { resolveBin } from "../project/packages";
import { ProcessGroup, waitForShutdownSignal } from "../project/processes";
import { runtimeExecutable } from "../project/runtime";

export interface Watcher {
  args: string[];
  /** The package executable to run, or `null` to run the runtime itself. */
  bin: null | { name: string; package: string };
}

/**
 * How to start the package watch runner: the built `package-watch.js` next to
 * the CLI bundle, or - when the CLI itself runs from TypeScript, as in its own
 * tests - the runner's source through tsx.
 */
export const packageWatchRunner = (): string[] => {
  const here = dirname(fileURLToPath(import.meta.url));
  const built = join(here, "package-watch.js");

  return existsSync(built)
    ? [built]
    : ["--import", "tsx", join(here, "..", "..", "package-watch.ts")];
};

/**
 * A plugin package in development.
 *
 * - The package watch runner: tsdown rebuilding the JavaScript in `dist/src`
 *   as sources change, and the declarations kept current next to it.
 * - `typecheck` (the default): `tsc --watch`, one TypeScript program that
 *   reports type errors and emits the declarations into `staging`; the runner
 *   copies them into `dist/src`.
 * - `typecheck: false`: no `tsc --watch`. The runner emits the declarations
 *   itself with a short-lived `tsc --noCheck` after each change, so no
 *   TypeScript program stays in memory - `tsc --watch` is what holds most of
 *   it, a whole program per package.
 *
 * Both are direct children of the CLI: stopping the group ends every watcher
 * it started.
 */
export const packageWatchers = ({
  staging,
  typecheck = true,
}: {
  staging: string;
  typecheck?: boolean;
}): Watcher[] => [
  ...(typecheck
    ? [
        {
          args: declarationsStep({ staging, watch: true }).args,
          bin: { name: "tsc", package: "typescript" },
        },
      ]
    : []),
  {
    args: [
      ...packageWatchRunner(),
      `--declarations=${typecheck ? "sync" : "emit"}`,
    ],
    bin: null,
  },
];

/**
 * A standalone API, restarted on every change: Bun restarts its TypeScript
 * entry itself (`bun --watch`), Node goes through `tsx watch`. Not `bun
 * --hot`: it re-evaluates every module, `node_modules` included, in the same
 * process, so Yjs warns it was imported twice and the WebSocket hub kept on
 * `globalThis` outlives the code that opened its sockets.
 */
export const apiWatchers = (runtime: Runtime): Watcher[] =>
  runtime === "bun"
    ? [{ args: ["--watch", join("src", "index.ts")], bin: null }]
    : [
        {
          args: ["watch", join("src", "index.ts")],
          bin: { name: "tsx", package: "tsx" },
        },
      ];

export const toProcess = (
  project: Project,
  watcher: Watcher,
  {
    env,
    runtime = "node",
  }: { env?: NodeJS.ProcessEnv; runtime?: Runtime } = {},
): RunProcessOptions =>
  // No bin: the runtime runs the entry itself. Otherwise a package's bin, run
  // by Node.
  watcher.bin === null
    ? {
        args: watcher.args,
        command: runtimeExecutable(runtime),
        cwd: project.root,
        env,
      }
    : {
        args: [
          resolveBin(project.root, watcher.bin.package, watcher.bin.name),
          ...watcher.args,
        ],
        command: process.execPath,
        cwd: project.root,
        env,
      };

/**
 * Runs long-lived watchers until one of them dies or the developer stops them.
 *
 * Every watcher is a direct child spawned without a shell, so stopping the
 * group reaches the real process - no `cmd.exe` or `sh` in between to orphan a
 * compiler when the parent goes away.
 */
export const runWatchers = async ({
  group = new ProcessGroup(),
  processes,
  signals,
  ui,
}: {
  group?: Pick<ProcessGroup, "firstExit" | "spawn" | "stop">;
  processes: readonly RunProcessOptions[];
  signals: SignalSource;
  ui: Ui;
}): Promise<number> => {
  processes.forEach(options => group.spawn(options));

  const outcome = await Promise.race([
    group.firstExit().then(code => ({ code, kind: "exit" as const })),
    waitForShutdownSignal(signals).then(() => ({
      code: 0,
      kind: "signal" as const,
    })),
  ]);

  ui.line();
  ui.note("Stopping...");
  await group.stop();

  if (outcome.kind === "exit" && outcome.code !== 0) {
    throw new RuntimeError(
      `A watcher exited with code ${String(outcome.code)}.`,
    );
  }

  return EXIT_CODE.ok;
};
