import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { stripVTControlCharacters } from "node:util";

import type { ReasonCode } from "./errors.ts";
import type { Candidate } from "./packages/candidate.ts";
import type { ProfileName } from "./profiles.ts";
import type { Recorder, Result } from "./report.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";
import type { ManagedProcess } from "./runtime/processes.ts";

import { VerificationError } from "./errors.ts";
import { loadCandidate, packCandidate } from "./packages/candidate.ts";
import {
  verifyGeneratedRanges,
  verifyInstalledTree,
  verifyLockfile,
} from "./packages/installed-tree.ts";
import { startRegistry } from "./packages/registry.ts";
import { profileOf } from "./profiles.ts";
import {
  configureProject,
  inspectImports,
  inspectRegistrationPage,
  inspectScaffold,
  listMigrations,
} from "./project.ts";
import {
  createRecorder,
  RESULT_FORMAT_VERSION,
  toFailure,
  writeResult,
} from "./report.ts";
import { customerEnvironment } from "./runtime/environment.ts";
import { waitForHealthy, waitForStatus } from "./runtime/health.ts";
import { freePort } from "./runtime/ports.ts";
import { startPostgres } from "./runtime/postgres.ts";
import { runCommand, startProcess } from "./runtime/processes.ts";
import { redact } from "./runtime/redact.ts";
import {
  cleanupRun,
  createRunState,
  createWorkDirectory,
} from "./runtime/run-state.ts";

const MINUTE = 60_000;
const PROJECT_NAME = "my-vitnode";

export type FaultKind = "substitute" | "withhold";

export interface Fault {
  kind: FaultKind;
  package: string;
}

export interface InstallOptions {
  /** A folder `verify:pack` or an earlier run wrote. Packs one when unset. */
  candidate?: string;
  /** Ignore the shared download cache. */
  cold: boolean;
  database: "auto" | "docker" | "native";
  deadlineMs: number;
  fault?: Fault;
  /** Keep the generated project after the run. */
  keep: boolean;
  profile: ProfileName;
  root: string;
  runId: string;
  signal: AbortSignal;
  skipBuild: boolean;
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

/** What `drizzle` and the bootstrap leave in a database. */
const readSchema = async (database: DisposablePostgres) => {
  const [[tables, users, roles]] = await database.query(
    `select (select count(*) from information_schema.tables
              where table_schema = 'public'),
            (select count(*) from core_users),
            (select count(*) from core_roles)`,
  );
  const columns = await database.query(
    `select table_name, column_name, data_type, is_nullable, column_default
       from information_schema.columns where table_schema = 'public'
      order by table_name, column_name`,
  );
  const journal = await database.query(
    "select name, hash from drizzle.__drizzle_migrations order by id",
  );

  return {
    columns: createHash("sha256").update(JSON.stringify(columns)).digest("hex"),
    journal: journal.map(row => row.join(" ")),
    roles: Number(roles),
    tables: Number(tables),
    users: Number(users),
  };
};

const expectEqual = (
  reason: ReasonCode,
  message: string,
  actual: unknown,
  expected: unknown,
): void => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  throw new VerificationError(reason, message, [
    `expected ${JSON.stringify(expected)}`,
    `observed ${JSON.stringify(actual)}`,
  ]);
};

/**
 * One clean installation: packs this checkout (or takes a packed candidate),
 * scaffolds a project with the packed CLI outside the repository, installs it
 * from a registry that has no other VitNode packages, proves the installed
 * bytes, and runs it on an empty database.
 *
 * Always resolves, with the outcome in the result it also wrote to disk.
 */
export const runInstall = async (options: InstallOptions): Promise<Result> => {
  const { fault, root, runId } = options;
  const profile = profileOf(options.profile);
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
  const project = join(work, "app", PROJECT_NAME);
  for (const path of ["app", "cli", "home", "logs", "tmp"]) {
    await mkdir(join(work, path));
  }

  const deadline = AbortSignal.timeout(options.deadlineMs);
  const overall = new AbortController();
  const onDeadline = () => {
    overall.abort(
      new VerificationError(
        "timeout",
        `The run did not finish within ${String(options.deadlineMs / MINUTE)} minutes.`,
      ),
    );
  };
  deadline.addEventListener("abort", onDeadline, { once: true });
  const recorder: Recorder = createRecorder({
    signal: AbortSignal.any([options.signal, overall.signal]),
  });
  const { check, stage } = recorder;

  const secrets: string[] = [];
  let candidate: Candidate | null = null;
  let candidateDigest = "";
  let registry: Awaited<ReturnType<typeof startRegistry>> | null = null;
  let database: DisposablePostgres | null = null;
  let app: ManagedProcess | null = null;
  let failure: Result["failure"] = null;

  console.log(
    `Clean install ${runId}: ${options.profile} (${profile.summary})`,
  );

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
        cacheDirectory: options.cold
          ? join(work, "tarballs")
          : join(
              process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"),
              "vitnode-verify",
              "tarballs",
            ),
        candidate: packed,
        directory: tarballs,
        log: () => undefined,
        temporary: join(work, "tmp"),
        ...(fault === undefined ? {} : { [fault.kind]: fault.package }),
      }),
    );
    registry = source;
    // Read by npm, pnpm and Bun, from the scaffold's own install as well.
    await writeFile(join(home, ".npmrc"), `registry=${source.url}/\n`);
    const env = customerEnvironment({
      checkoutRoot: root,
      home,
      temp: join(work, "tmp"),
    });

    /** An install, with a refused VitNode package named as the cause. */
    const install = async (cwd: string, name: string, signal: AbortSignal) => {
      try {
        await runCommand({
          args: ["install"],
          command: "bun",
          cwd,
          env,
          logFile: log(name),
          onStart: state.recordProcess,
          reason: "install-failed",
          runDirectory: cwd,
          signal,
        });
      } catch (error) {
        const refused = source.stats().refused;
        if (refused.length === 0 || signal.aborted) throw error;
        throw new VerificationError(
          "package-missing",
          `The candidate does not provide ${refused.join(", ")}.`,
          error instanceof VerificationError ? error.details : [],
        );
      }
    };

    await stage("scaffold with the packed CLI", 3 * MINUTE, async signal => {
      const cli = join(work, "cli");
      const { scaffold, version } = packed.target;
      await writeFile(
        join(cli, "package.json"),
        JSON.stringify({
          dependencies: { [scaffold]: version },
          private: true,
        }),
      );
      await install(cli, "install-cli", signal);
      await verifyInstalledTree({
        candidate: packed,
        checkoutRoot: root,
        directory: tarballs,
        expected: [scaffold],
        projectRoot: cli,
        temporary: join(work, "tmp"),
      });
      const cliRoot = join(cli, "node_modules", scaffold);
      const { bin } = JSON.parse(
        await readFile(join(cliRoot, "package.json"), "utf8"),
      ) as { bin?: Record<string, string> };
      const entry = bin?.[scaffold];
      if (entry === undefined) {
        throw new VerificationError(
          "candidate-invalid",
          `${scaffold} has no "${scaffold}" bin entry.`,
        );
      }

      const { output } = await runCommand({
        args: [join(cliRoot, entry), PROJECT_NAME, ...profile.scaffoldArgs],
        command: "node",
        cwd: join(work, "app"),
        env,
        logFile: log("scaffold"),
        onStart: state.recordProcess,
        reason: "command-failed",
        runDirectory: join(work, "app"),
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
      check("scaffold.shape", await inspectScaffold(project, profile));
      const ranges = await verifyGeneratedRanges(project, packed);
      check(
        "scaffold.ranges",
        [...new Set(ranges.map(({ name, spec }) => `${name}@${spec}`))].join(
          ", ",
        ),
      );
    });

    await stage("install dependencies", 8 * MINUTE, async signal => {
      await install(project, "install", signal);
      const { cached, upstream } = source.stats();
      check(
        "install.completed",
        `${String(upstream)} third-party tarballs downloaded, ${String(cached)} cached`,
      );
    });

    await stage("verify installed packages", 2 * MINUTE, async () => {
      const expected = profile.packages;
      const installed = await verifyInstalledTree({
        candidate: packed,
        checkoutRoot: root,
        directory: tarballs,
        expected,
        projectRoot: project,
        temporary: join(work, "tmp"),
      });
      check(
        "packages.identical",
        installed
          .map(
            ({ files, name, version }) =>
              `${name}@${version} (${String(files)} files)`,
          )
          .join(", "),
      );
      const lockfile = await verifyLockfile({
        candidate: packed,
        expected,
        projectRoot: project,
      });
      check("packages.locked", `${lockfile.file} ${lockfile.digest}`);
    });

    const postgres = await stage("start PostgreSQL", 4 * MINUTE, async signal =>
      startPostgres({
        directory: join(work, "postgres"),
        driver: options.database,
        logFile: log("postgres"),
        onContainer: state.recordContainer,
        onNative: state.recordDatabase,
        runId,
        signal,
      }),
    );
    database = postgres;

    const port = await freePort();
    const origin = `http://localhost:${String(port)}`;
    const boot = async (name: string, signal: AbortSignal) => {
      const started = startProcess({
        args: ["run", "dev"],
        command: "bun",
        cwd: project,
        env,
        logFile: log(name),
        runDirectory: project,
      });
      app = started;
      state.recordProcess(started.pid);
      await waitForHealthy({ origin, process: started, signal });

      return started;
    };

    const first = await stage("first boot", 4 * MINUTE, async signal => {
      const configured = await configureProject({
        databaseUrl: postgres.url,
        origin,
        port,
        profile,
        projectRoot: project,
      });
      secrets.push(...configured.secrets);
      expectEqual(
        "unexpected",
        "The database was not empty before the first boot.",
        await postgres.query(
          "select count(*) from information_schema.tables where table_schema = 'public'",
        ),
        [["0"]],
      );

      const started = await boot("boot-1", signal);
      check("app.ready", "/api/health and /api/health/ready report ok");
      check("app.registration", await inspectRegistrationPage(origin, signal));
      check("app.imports", await inspectImports(project, profile));
      const migrations = await listMigrations(project, profile);
      const schema = await readSchema(postgres);
      expectEqual(
        "unexpected",
        "The first boot did not generate and apply one migration.",
        {
          applied: schema.journal.map(row => row.split(" ")[0]),
          generated: migrations.length,
        },
        { applied: migrations, generated: 1 },
      );
      expectEqual(
        "unexpected",
        "A new installation already has members.",
        schema.users,
        0,
      );
      check(
        "database.fresh",
        `${String(schema.tables)} tables, ${String(schema.roles)} roles, 0 members, migration ${migrations.join(", ")}`,
      );
      await started.stop();

      return { migrations, schema };
    });

    const running = await stage("restart", 3 * MINUTE, async signal => {
      const started = await boot("boot-2", signal);
      await inspectRegistrationPage(origin, signal);
      expectEqual(
        "unexpected",
        "Restarting changed the database or its migrations.",
        {
          migrations: await listMigrations(project, profile),
          schema: await readSchema(postgres),
        },
        first,
      );
      check(
        "app.restart",
        "ready again, same columns, roles and migration journal",
      );

      return started;
    });

    await stage("database outage", 2 * MINUTE, async signal => {
      await postgres.stop();
      await waitForStatus({
        httpStatus: 503,
        origin,
        process: running,
        signal,
        status: "unavailable",
      });
      await postgres.start(signal);
      await waitForHealthy({ origin, process: running, signal });
      check("outage.readiness", "503 unavailable, then ok again");

      await running.stop();
      await postgres.stop();
      const offline = startProcess({
        args: ["run", "dev"],
        command: "bun",
        cwd: project,
        env,
        logFile: log("boot-offline"),
        runDirectory: project,
      });
      app = offline;
      state.recordProcess(offline.pid);
      const exited = await Promise.race([
        offline.exited,
        new Promise<null>(resolve => {
          signal.addEventListener("abort", () => {
            resolve(null);
          });
        }),
      ]);
      const useful = /ECONNREFUSED|could not connect to the database/i.test(
        offline.output(),
      );
      if (exited === null || exited.code === 0 || !useful) {
        throw new VerificationError(
          "database-unavailable",
          exited === null
            ? "Starting without a database did not end."
            : `Starting without a database exited with ${String(exited.code)}${useful ? "" : " and no reason"}.`,
          [offline.tail(15)],
        );
      }
      check(
        "outage.boot",
        `exits with ${String(exited.code)} and names the connection`,
      );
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

  deadline.removeEventListener("abort", onDeadline);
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
  // Assigned inside the stages' callbacks, which control flow cannot see.
  const lastApp = app as ManagedProcess | null;
  if (lastApp !== null) await attempt("app", async () => lastApp.stop());
  if (database !== null) {
    const { destroy, url } = database;
    secrets.push(url);
    await attempt("database", destroy);
  }
  if (registry !== null) await attempt("registry", registry.close);
  const stats = registry?.stats();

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
    checks: recorder.checks,
    database:
      database === null
        ? null
        : { driver: database.driver, version: database.version },
    durationMs: endedAt.getTime() - startedAt.getTime(),
    endedAt: endedAt.toISOString(),
    evidence: ["candidate/candidate.json", "summary.md", "logs"],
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
    stages: recorder.stages,
    startedAt: startedAt.toISOString(),
    teardown,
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
