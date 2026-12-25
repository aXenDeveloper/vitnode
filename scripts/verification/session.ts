import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { stripVTControlCharacters } from "node:util";

import type { ReasonCode } from "./errors.ts";
import type { Candidate } from "./packages/candidate.ts";
import type { CandidateRegistry } from "./packages/registry.ts";
import type { Profile } from "./profiles.ts";
import type { Recorder, Result, ResultKind } from "./report.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";
import type { ManagedProcess, ProcessOptions } from "./runtime/processes.ts";

import { VerificationError } from "./errors.ts";
import { loadCandidate, packCandidate } from "./packages/candidate.ts";
import { verifyInstalledTree } from "./packages/installed-tree.ts";
import { installArgs } from "./packages/package-manager.ts";
import { startRegistry } from "./packages/registry.ts";
import {
  createRecorder,
  RESULT_FORMAT_VERSION,
  toFailure,
  writeResult,
} from "./report.ts";
import { customerEnvironment } from "./runtime/environment.ts";
import { startPostgres } from "./runtime/postgres.ts";
import { runCommand, startProcess } from "./runtime/processes.ts";
import { redact } from "./runtime/redact.ts";
import {
  cleanupRun,
  createRunState,
  createWorkDirectory,
} from "./runtime/run-state.ts";

export const MINUTE = 60_000;

export type FaultKind = "substitute" | "withhold";

export interface Fault {
  kind: FaultKind;
  package: string;
}

export interface SessionOptions {
  /** A folder `verify:pack` or an earlier run wrote. Packs one when unset. */
  candidate?: string;
  /** Ignore the shared download cache. */
  cold: boolean;
  database: "auto" | "docker" | "native";
  deadlineMs: number;
  fault?: Fault;
  /** Keep the generated project after the run. */
  keep: boolean;
  root: string;
  runId: string;
  signal: AbortSignal;
  skipBuild: boolean;
}

export interface Session {
  artifacts: string;
  candidate: Candidate;
  /** Holds the candidate's tarballs. */
  candidateDirectory: string;
  check: Recorder["check"];
  /** The only environment anything from the generated project runs with. */
  env: Record<string, string>;
  /** Extra report files, relative to the run's folder. */
  evidence: string[];
  /** Installs `cwd` with its own package manager. */
  install: (options: {
    cwd: string;
    log: string;
    manager?: Profile["packageManager"];
    signal: AbortSignal;
  }) => Promise<void>;
  log: (name: string) => string;
  /** Called in reverse order when the run ends, however it ends. */
  onTeardown: (name: string, task: () => Promise<unknown>) => void;
  registry: CandidateRegistry;
  root: string;
  /** Runs one command in the project's folder to its end. */
  run: (
    options: Omit<ProcessOptions, "env" | "logFile" | "runDirectory"> & {
      env?: Record<string, string>;
      log: string;
      /** Only processes working in here are stopped with it. */
      runDirectory?: string;
      reason?: ReasonCode;
      signal: AbortSignal;
    },
  ) => Promise<{ code: number; output: string }>;
  runId: string;
  /** Scaffolds `<work>/<folder>/<name>` with the packed CLI. */
  scaffold: (options: {
    /** Questions to answer; with none, any question fails the run. */
    answers?: Profile["answers"];
    args: readonly string[];
    folder: string;
    name: string;
    /** `false` when an answer types the name instead of an argument. */
    nameArgument?: boolean;
    signal: AbortSignal;
  }) => Promise<string>;
  /** Values that must never reach a report. */
  secrets: string[];
  skip: Recorder["skip"];
  stage: Recorder["stage"];
  /** Starts a process that ends with the run at the latest. */
  start: (
    options: Omit<ProcessOptions, "env" | "logFile" | "runDirectory"> & {
      env?: Record<string, string>;
      log: string;
      runDirectory?: string;
    },
  ) => ManagedProcess;
  startDatabase: (signal: AbortSignal) => Promise<DisposablePostgres>;
  /** Private scratch space, gone after the run. */
  work: string;
}

export const artifactDirectory = (root: string, runId: string): string =>
  join(root, ".verification", runId);

/** Builds what a release packs, in the release workflow's order. */
export const buildPackages = async ({
  logFile,
  root,
  runDirectory,
  signal,
}: {
  logFile: string;
  root: string;
  runDirectory: string;
  signal: AbortSignal;
}): Promise<void> => {
  for (const script of ["build:scripts", "build:plugins"]) {
    await runCommand({
      args: ["run", script],
      command: "bun",
      cwd: root,
      // The one step that is not the customer's: it builds this checkout.
      env: { ...process.env, TURBO_UI: "false" } as Record<string, string>,
      logFile,
      reason: "build-failed",
      runDirectory,
      signal,
    });
  }
};

export const tarballCache = (): string =>
  join(
    process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"),
    "vitnode-verify",
    "tarballs",
  );

const copyLogs = async (
  from: string,
  to: string,
  secrets: readonly string[],
): Promise<void> => {
  for (const name of await readdir(from)) {
    await writeFile(
      join(to, name),
      redact(await readFile(join(from, name), "utf8"), secrets),
    );
  }
};

/**
 * Everything the kinds of run share: a private work folder, the candidate and
 * its registry, an environment without the developer's, a deadline, and a
 * cleanup that runs after a pass, a failure, a timeout and Ctrl+C alike.
 *
 * Always resolves, with the outcome in the result it also wrote to disk.
 */
export const runSession = async (
  options: SessionOptions & {
    kind: ResultKind;
    profile: string;
    title: string;
  },
  body: (session: Session) => Promise<void>,
): Promise<Result> => {
  const { fault, root, runId } = options;
  const startedAt = new Date();
  const artifacts = artifactDirectory(root, runId);
  await mkdir(join(artifacts, "logs"), { recursive: true });
  const work = createWorkDirectory();
  const state = createRunState({
    checkoutRoot: root,
    runId,
    workDirectory: work,
  });
  const log = (name: string) => join(work, "logs", `${name}.log`);
  const home = join(work, "home");
  const temporary = join(work, "tmp");
  for (const path of ["cli", "home", "logs", "tmp"]) {
    await mkdir(join(work, path));
  }

  const overall = new AbortController();
  const timer = setTimeout(() => {
    overall.abort(
      new VerificationError(
        "timeout",
        `The run did not finish within ${String(options.deadlineMs / MINUTE)} minutes.`,
      ),
    );
  }, options.deadlineMs);
  const recorder = createRecorder({
    signal: AbortSignal.any([options.signal, overall.signal]),
  });
  const { check, stage } = recorder;

  const secrets: string[] = [];
  const evidence = ["candidate/candidate.json", "summary.md", "logs"];
  const teardowns: { name: string; task: () => Promise<unknown> }[] = [];
  const onTeardown: Session["onTeardown"] = (name, task) => {
    teardowns.push({ name, task });
  };
  let candidate: Candidate | null = null;
  let candidateDigest = "";
  let registry: CandidateRegistry | null = null;
  let database: DisposablePostgres | null = null;
  let failure: Result["failure"] = null;

  console.log(`${options.title} ${runId}: ${options.profile}`);

  try {
    if (options.candidate === undefined && !options.skipBuild) {
      await stage("build packages", 10 * MINUTE, async signal =>
        buildPackages({
          logFile: log("build"),
          root,
          runDirectory: work,
          signal,
        }),
      );
    }

    const tarballs = join(artifacts, "candidate");
    const packed = await stage("pack candidate", 3 * MINUTE, async () => {
      if (options.candidate === undefined) {
        await packCandidate({
          directory: tarballs,
          log: message => {
            console.log(`    ${message}`);
          },
          root,
          runId,
        });
      } else if (options.candidate !== tarballs) {
        await cp(options.candidate, tarballs, { recursive: true });
      }
      // Read back either way, so the run uses what the manifest describes.
      const loaded = await loadCandidate(tarballs);
      loaded.warnings.forEach(warning => {
        console.log(`    ! ${warning}`);
      });
      candidateDigest = createHash("sha256")
        .update(await readFile(join(tarballs, "candidate.json")))
        .digest("hex");
      check(
        "candidate.valid",
        `${String(loaded.packages.length)} tarballs at ${loaded.target.version} from ${loaded.source.sha.slice(0, 12)}${loaded.source.dirty ? " with uncommitted changes" : ""}`,
      );

      return loaded;
    });
    candidate = packed;

    const source = await stage("start registry", MINUTE, async () =>
      startRegistry({
        cacheDirectory: options.cold ? join(work, "tarballs") : tarballCache(),
        candidate: packed,
        directory: tarballs,
        log: () => undefined,
        temporary,
        ...(fault === undefined ? {} : { [fault.kind]: fault.package }),
      }),
    );
    registry = source;
    // Read by npm, pnpm and Bun, from the scaffold's own install as well.
    await writeFile(join(home, ".npmrc"), `registry=${source.url}/\n`);
    const env = customerEnvironment({
      checkoutRoot: root,
      home,
      temp: temporary,
    });

    const run: Session["run"] = async ({ env: extra, log: name, ...command }) =>
      runCommand({
        runDirectory: command.cwd,
        ...command,
        env: { ...env, ...extra },
        logFile: log(name),
        onStart: state.recordProcess,
      });

    /** An install, with a refused VitNode package named as the cause. */
    const install: Session["install"] = async ({
      cwd,
      log: name,
      manager = "bun",
      signal,
    }) => {
      try {
        await run({
          args: installArgs(manager),
          command: manager,
          cwd,
          log: name,
          reason: "install-failed",
          signal,
        });
      } catch (error) {
        const { refused } = source.stats();
        if (refused.length === 0 || signal.aborted) throw error;
        throw new VerificationError(
          "package-missing",
          `The candidate does not provide ${refused.join(", ")}.`,
          error instanceof VerificationError ? error.details : [],
        );
      }
    };

    let cliEntry: Promise<string> | undefined;
    /** Installs the packed CLI once and proves it is the candidate's. */
    const installCli = async (signal: AbortSignal): Promise<string> => {
      const cli = join(work, "cli");
      const { scaffold: name, version } = packed.target;
      await writeFile(
        join(cli, "package.json"),
        JSON.stringify({ dependencies: { [name]: version }, private: true }),
      );
      await install({ cwd: cli, log: "install-cli", signal });
      await verifyInstalledTree({
        candidate: packed,
        checkoutRoot: root,
        directory: tarballs,
        expected: [name],
        projectRoot: cli,
        temporary,
      });
      const cliRoot = join(cli, "node_modules", name);
      const { bin } = JSON.parse(
        await readFile(join(cliRoot, "package.json"), "utf8"),
      ) as { bin?: Record<string, string> };
      const entry = bin?.[name];
      if (entry === undefined) {
        throw new VerificationError(
          "candidate-invalid",
          `${name} has no "${name}" bin entry.`,
        );
      }

      return join(cliRoot, entry);
    };

    await body({
      artifacts,
      candidate: packed,
      candidateDirectory: tarballs,
      check,
      env,
      evidence,
      install,
      log,
      onTeardown,
      registry: source,
      root,
      run,
      runId,
      scaffold: async ({
        answers,
        args,
        folder,
        name,
        nameArgument = true,
        signal,
      }) => {
        cliEntry ??= installCli(signal);
        const entry = await cliEntry;
        const parent = join(work, folder);
        await mkdir(parent, { recursive: true });
        const { output } = await run({
          ...(answers === undefined ? {} : { answers }),
          args: [entry, ...(nameArgument ? [name] : []), ...args],
          command: "node",
          cwd: parent,
          log: `scaffold-${folder.replaceAll("/", "-")}`,
          reason: "command-failed",
          signal,
        });
        // With stdin closed, a question cancels the setup - and exits with 0.
        if (output.includes("setup cancelled")) {
          throw new VerificationError(
            "prompt-unanswered",
            "The scaffold asked a question the profile does not answer.",
            output.split("\n").slice(-12),
          );
        }

        return join(parent, name);
      },
      secrets,
      skip: recorder.skip,
      stage,
      start: ({ env: extra, log: name, ...command }) => {
        const started = startProcess({
          runDirectory: command.cwd,
          ...command,
          env: { ...env, ...extra },
          logFile: log(name),
        });
        state.recordProcess(started.pid);
        onTeardown(name, async () => started.stop());

        return started;
      },
      startDatabase: async signal => {
        const started = await startPostgres({
          directory: join(work, "postgres"),
          driver: options.database,
          logFile: log("postgres"),
          onContainer: state.recordContainer,
          onNative: state.recordDatabase,
          runId,
          signal,
        });
        database = started;
        secrets.push(started.password);
        onTeardown("database", started.destroy);

        return started;
      },
      work,
    });
    if (fault !== undefined) {
      throw new VerificationError(
        "control-not-detected",
        `Nothing noticed ${fault.kind}:${fault.package}. Does ${options.profile} install it?`,
      );
    }
  } catch (error) {
    failure = toFailure(error, recorder.failedStage());
  }

  clearTimeout(timer);
  const teardown: Result["teardown"] = { failed: [], status: "passed" };
  const teardownStartedAt = performance.now();
  const attempt = async (name: string, task: () => Promise<unknown>) => {
    try {
      await task();
    } catch (error) {
      teardown.failed.push(
        `${name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  for (const { name, task } of teardowns.toReversed())
    await attempt(name, task);
  // Assigned in callbacks, which control flow cannot see.
  const source = registry as CandidateRegistry | null;
  if (source !== null) await attempt("registry", source.close);
  const stats = source?.stats();

  // Copied before the project goes, and only after secrets are out of them.
  await attempt("logs", async () =>
    copyLogs(join(work, "logs"), join(artifacts, "logs"), secrets),
  );
  // Also with `--keep`: a server that was interrupted while it started is only
  // known to the state file.
  const { failed } = await cleanupRun(state.path, {
    keepDirectory: options.keep,
  });
  teardown.failed.push(...failed);
  if (options.keep) {
    teardown.status = "kept";
    console.log(`  Kept ${work}`);
  }
  if (teardown.failed.length > 0) {
    teardown.status = "failed";
    failure ??= {
      details: teardown.failed,
      message: "The run passed but left something behind.",
      reason: "cleanup-failed",
      stage: "cleanup",
    };
  }
  recorder.stages.push({
    durationMs: Math.round(performance.now() - teardownStartedAt),
    name: "cleanup",
    status: teardown.failed.length > 0 ? "failed" : "passed",
  });

  const endedAt = new Date();
  const known = candidate as Candidate | null;
  const used = database as DisposablePostgres | null;
  const interrupted = failure?.reason === "interrupted";
  const result: Result = {
    candidate:
      known === null
        ? null
        : {
            digest: candidateDigest,
            sha: known.source.sha,
            version: known.target.version,
            warnings: known.warnings,
          },
    checks: recorder.checks.map(({ id, observed }) => ({
      id,
      observed: redact(observed, secrets),
    })),
    database:
      used === null ? null : { driver: used.driver, version: used.version },
    durationMs: endedAt.getTime() - startedAt.getTime(),
    endedAt: endedAt.toISOString(),
    evidence,
    exitCode: failure === null ? 0 : interrupted ? 130 : 1,
    failure:
      failure === null
        ? null
        : {
            ...failure,
            details: failure.details
              .map(line => redact(stripVTControlCharacters(line), secrets))
              .filter(line => line.trim() !== ""),
            message: redact(failure.message, secrets),
          },
    fault: fault === undefined ? null : `${fault.kind}:${fault.package}`,
    formatVersion: RESULT_FORMAT_VERSION,
    kind: options.kind,
    outcome: failure === null ? "passed" : "failed",
    profile: options.profile,
    registry:
      stats === undefined
        ? null
        : {
            cached: stats.cached,
            candidate: stats.candidate,
            downloaded: stats.upstream,
            refused: stats.refused,
          },
    runId,
    skipped: recorder.skipped,
    stages: recorder.stages,
    startedAt: startedAt.toISOString(),
    teardown,
    title: options.title,
  };
  await writeResult(artifacts, result);

  if (result.failure !== null) {
    const { details, message, reason, stage: at } = result.failure;
    console.error(`\n✖ ${reason} in "${at ?? "setup"}": ${message}`);
    details.forEach(line => {
      console.error(`    ${line.replaceAll("\n", "\n    ")}`);
    });
  }
  console.log(
    `\n${result.outcome === "passed" ? "✔ Passed" : "✖ Failed"} in ${(result.durationMs / 1000).toFixed(1)}s, cleanup ${teardown.status}. Report: ${relative(root, join(artifacts, "summary.md"))}`,
  );

  return result;
};
