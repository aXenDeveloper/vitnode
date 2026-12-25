/**
 * Verifies that what a release would publish installs and runs for a customer.
 *
 *   bun run verify:install --profile bun-core
 *
 * `bun run verify:install --help` lists the options. Everything runs on
 * disposable local resources; nothing here can publish. How it works and how
 * to debug it: docs/verification/README.md.
 */
import { writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

import type { Browser, JourneyId, Tier } from "../../e2e/catalog.ts";
import type { ReasonCode } from "./errors.ts";
import type { InstallOptions } from "./install.ts";
import type { Fault } from "./session.ts";

import { isJourneyId, journeysOf } from "../../e2e/catalog.ts";
import { SERVE_FILE } from "../../e2e/run-file.ts";
import { throwIfAborted, VerificationError } from "./errors.ts";
import { runInstall } from "./install.ts";
import { runJourneys, runServe } from "./journeys.ts";
import { packCandidate, readReleasePackages } from "./packages/candidate.ts";
import { isProfileName, PROFILE_NAMES, profileOf } from "./profiles.ts";
import {
  cleanupRun,
  createRunState,
  createWorkDirectory,
  listStaleRuns,
} from "./runtime/run-state.ts";
import { runPlan, runVerdict } from "./selection/commands.ts";
import { idOfCase, readPlan } from "./selection/plan.ts";
import { artifactDirectory, buildPackages } from "./session.ts";

const ROOT = resolve(__dirname, "../..");
const DATABASES = ["auto", "docker", "native"] as const;
const FAULTS = ["substitute", "withhold"] as const;

const HELP = `Usage: bun run <command> [options]

Commands
  verify:install    Pack, scaffold, install and start a fresh project
  verify:controls   Break the candidate on purpose and check it is caught
  verify:upgrade    Update a real earlier release in place and compare its data
  verify:matrix     Every supported way to install, one outcome per row
  verify:full       Everything the weekly verification runs, on this machine
  verify:plan       What a change has to pass: --base and --head, or everything
  verify:verdict    Hold the receipts of all jobs against the plan
  verify:self       Check the selector and the verdict themselves
  verify:pack       Only build and pack, for --candidate
  verify:cleanup    Remove what a killed run left behind
  e2e:smoke         Smoke journeys on a production build and a clean dev boot
  e2e:full          Every journey, in every browser it names
  e2e:selected      The journeys of --plan, --ids or --tier
  e2e:serve         Keep a prepared app, to run single specs while editing

Options
  --profile <name>          ${PROFILE_NAMES.map(name => `${name}: ${profileOf(name).summary}`).join("\n                            ")}
  --candidate <folder>      Test tarballs that are already packed
  --skip-build              Pack the current dist folders without building
  --database <driver>       auto (default), docker or native
  --fault <kind>:<package>  withhold or substitute one package (install and
                            upgrade)
  --from <version>          Release to upgrade from (default: the newest older one)
  --recovery                Also rehearse failed migrations and restores
  --no-redis                Leave out the Redis rows of the matrix
  --cold                    Ignore the shared download cache
  --deadline <minutes>      Stop the run after this long (default 20). For verify:full
                            and verify:matrix, each part on its own
  --deadline-at <ms>        Stop at this Unix time in milliseconds, if that is sooner
  --run-id <id>             Name of the report folder in .verification/
  --ids <A,B>               Journeys to run (e2e:selected)
  --tier <tier>             smoke, pr or full (e2e:selected)
  --browsers <a,b>          chromium, firefox, mobile, webkit
  --plan <file>             A plan of verify:plan (e2e:selected, verify:verdict)
  --base, --head <commit>   The change to plan for (verify:plan)
  --shards <n>              Split a plan into this many parts instead of its own choice
  --output <file>           Where verify:plan and verify:verdict write their JSON
  --shard <i/n>             One part of the plan or selection
  --workers <n>             Journeys at once (default 2)
  --repeat <n>              Run the selection again on new sites
  --dev, --no-dev           With or without the dev boot (e2e:smoke and e2e:full have it)
  --keep                    Keep the generated project (not its services)

Exit status: 0 passed, 1 failed, 2 wrong options, 130 interrupted.`;

const usage = (message: string): VerificationError =>
  new VerificationError("usage", message);

const oneOf = <T extends string>(
  value: string,
  choices: readonly T[],
  option: string,
): T => {
  const choice = choices.find(name => name === value);
  if (choice === undefined) {
    throw usage(`${option} must be one of ${choices.join(", ")}.`);
  }

  return choice;
};

const parseFault = async (value: string): Promise<Fault> => {
  const separator = value.indexOf(":");
  const kind = oneOf(value.slice(0, separator), FAULTS, "--fault <kind>");
  const name = value.slice(separator + 1);
  const { names } = await readReleasePackages(ROOT);
  if (!names.includes(name)) {
    throw usage(`--fault names ${name}, which is not in the release.`);
  }

  return { kind, package: name };
};

const newRunId = (): string =>
  `${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${process.pid.toString(36)}`;

/** Each fault, and the reason a run has to give for it before any boot. */
const CONTROLS: { fault: Fault; reason: ReasonCode }[] = [
  {
    fault: { kind: "withhold", package: "@vitnode/api" },
    reason: "package-missing",
  },
  {
    fault: { kind: "substitute", package: "@vitnode/core" },
    reason: "package-substituted",
  },
];

interface Verdict {
  booted: boolean;
  detected: boolean;
  expected: ReasonCode;
  fault: string;
  observed: string;
  /** The run with the details, in `.verification/`. */
  run: string;
}

const runControls = async (options: InstallOptions): Promise<number> => {
  const verdicts: Verdict[] = [];
  let { candidate } = options;
  for (const { fault, reason } of CONTROLS) {
    const runId = `${options.runId}-${fault.kind}`;
    const { exitCode, failure, stages } = await runInstall({
      ...options,
      candidate,
      fault,
      runId,
    });
    if (exitCode === 130) return exitCode;
    candidate = join(artifactDirectory(ROOT, runId), "candidate");
    const booted = stages.some(({ name }) => name === "first boot");
    const named = JSON.stringify(failure).includes(fault.package);
    verdicts.push({
      booted,
      detected: failure?.reason === reason && named && !booted,
      expected: reason,
      fault: `${fault.kind}:${fault.package}`,
      observed: failure?.reason ?? "passed",
      run: runId,
    });
  }

  const passed = verdicts.every(({ detected }) => detected);
  const lines = verdicts.map(
    ({ detected, expected, fault, observed }) =>
      `${detected ? "✔ caught" : "✖ missed"} ${fault}: expected ${expected}, got ${observed}`,
  );
  console.log(`\nControls\n  ${lines.join("\n  ")}`);
  await writeFile(
    join(ROOT, ".verification", `${options.runId}-controls.md`),
    `# Controls: ${passed ? "passed" : "failed"}\n\nThe installs below were broken on purpose and had to fail.\n\n${lines.map(line => `- ${line}`).join("\n")}\n`,
  );
  await writeFile(
    join(ROOT, ".verification", `${options.runId}-controls.json`),
    `${JSON.stringify({ controls: verdicts, formatVersion: 1, outcome: passed ? "passed" : "failed", runId: options.runId }, null, 2)}\n`,
  );

  return passed ? 0 : 1;
};

const runPack = async ({
  runId,
  signal,
  skipBuild,
}: InstallOptions): Promise<number> => {
  const directory = join(artifactDirectory(ROOT, runId), "candidate");
  const work = createWorkDirectory();
  const state = createRunState({
    checkoutRoot: ROOT,
    runId,
    workDirectory: work,
  });
  try {
    if (!skipBuild) {
      await buildPackages({
        logFile: join(work, "build.log"),
        root: ROOT,
        runDirectory: work,
        signal,
      });
    }
    await packCandidate({ directory, log: console.log, root: ROOT, runId });
    throwIfAborted(signal);
  } finally {
    await cleanupRun(state.path);
  }
  console.log(
    `✔ Packed. Test it with --candidate ${relative(ROOT, directory)}`,
  );

  return 0;
};

const runCleanup = async (): Promise<number> => {
  const stale = listStaleRuns();
  const failed: string[] = [];
  for (const path of stale) {
    const outcome = await cleanupRun(path);
    outcome.removed.forEach(item => {
      console.log(`  ✔ ${item}`);
    });
    failed.push(...outcome.failed);
  }
  failed.forEach(item => {
    console.error(`  ✖ ${item}`);
  });
  console.log(`${String(stale.length)} abandoned runs cleaned up.`);

  return failed.length === 0 ? 0 : 1;
};

interface Options extends InstallOptions {
  base?: string;
  browsers?: Browser[];
  budgetSeconds?: number;
  candidateDigest?: string;
  createdAt?: string;
  dev?: boolean;
  firstRunnerAt?: string;
  from?: string;
  head?: string;
  ids?: JourneyId[];
  plan?: string;
  /** `--profile` was on the command line, not the default. */
  profileGiven: boolean;
  output?: string;
  receipts?: string;
  recovery: boolean;
  redis: boolean;
  repeat: number;
  shard?: { current: number; total: number };
  shards?: number;
  tier?: Tier;
  workers: number;
}

const journeyCommand =
  (preset: { dev: boolean; tier?: Tier }) =>
  async (options: Options): Promise<number> => {
    const tier =
      preset.tier ?? options.tier ?? (options.ids ? "pr" : undefined);
    if (options.plan !== undefined) {
      const plan = await readPlan(options.plan);
      const { current, total } = options.shard ?? { current: 1, total: 1 };
      if (options.shard && total !== plan.shards.length) {
        throw usage(
          `The plan has ${String(plan.shards.length)} shards, not ${String(total)}.`,
        );
      }
      // Without --shard: everything the plan selected, on this machine.
      const cases = options.shard ? plan.shards[current - 1] : plan.cases;
      if (cases.length === 0) {
        throw usage(`Nothing to run: ${plan.nothingToRun ?? "empty plan"}.`);
      }

      return (
        await runJourneys({
          ...options,
          browsers: undefined,
          cases,
          dev: options.dev ?? false,
          ids: [...new Set(cases.map(idOfCase))],
          tier: "full",
        })
      ).exitCode;
    }
    if (tier === undefined) {
      throw usage("e2e:selected needs --plan, --ids or --tier.");
    }

    return (
      await runJourneys({
        ...options,
        dev: options.dev ?? preset.dev,
        ids: options.ids ?? journeysOf(tier),
        tier,
      })
    ).exitCode;
  };

/**
 * The weekly scope on one machine: one candidate, then every part on it. A
 * part that fails doesn't stop the next one, so one run shows everything.
 */
const runFull = async (options: Options): Promise<number> => {
  const { runId } = options;
  let { candidate } = options;
  if (candidate === undefined) {
    const packed = await runPack(options);
    if (packed !== 0) return packed;
    candidate = join(artifactDirectory(ROOT, runId), "candidate");
  }
  const parts: [string, (part: Options) => Promise<number>][] = [
    ["matrix", COMMANDS.matrix],
    ["controls", COMMANDS.controls],
    ["upgrade", COMMANDS.upgrade],
    ["journeys", COMMANDS["journeys-full"]],
  ];
  const outcomes: string[] = [];
  let failed = false;
  for (const [name, run] of parts) {
    throwIfAborted(options.signal);
    const code = await run({
      ...options,
      candidate,
      recovery: true,
      runId: `${runId}-${name}`,
    });
    if (code === 130) return code;
    failed ||= code !== 0;
    outcomes.push(`${code === 0 ? "✔" : "✖"} ${name}`);
  }
  console.log(`\nFull verification\n  ${outcomes.join("\n  ")}`);

  return failed ? 1 : 0;
};

const COMMANDS: Record<string, (options: Options) => Promise<number>> = {
  cleanup: runCleanup,
  controls: runControls,
  install: async options => {
    const { runProfile } = await import("./matrix/index.ts");

    return (await runProfile(options)).exitCode;
  },
  full: runFull,
  matrix: async options => {
    const { runMatrix } = await import("./matrix/index.ts");

    return runMatrix({
      ...options,
      profiles: options.profileGiven ? [options.profile] : undefined,
      redis: options.redis,
    });
  },
  upgrade: async options => {
    const { runUpgrade } = await import("./upgrade/index.ts");

    return (
      await runUpgrade({
        ...options,
        from: options.from,
        recovery: options.recovery,
      })
    ).exitCode;
  },
  "journeys-full": journeyCommand({ dev: true, tier: "full" }),
  "journeys-selected": journeyCommand({ dev: false }),
  "journeys-smoke": journeyCommand({ dev: true, tier: "smoke" }),
  pack: runPack,
  plan: async ({ base, head, output, shards }) => {
    if ((base === undefined) !== (head === undefined)) {
      throw usage("verify:plan takes --base and --head together.");
    }

    return runPlan({ base, head, output, root: ROOT, shards });
  },
  serve: async options =>
    (await runServe({ ...options, serveFile: SERVE_FILE })).exitCode,
  verdict: async ({ plan, receipts, ...options }) => {
    if (plan === undefined || receipts === undefined) {
      throw usage("verify:verdict needs --plan and --receipts.");
    }

    return runVerdict({ ...options, plan, receipts });
  },
};

const BROWSERS = ["chromium", "firefox", "mobile", "webkit"] as const;
const TIERS = ["smoke", "pr", "full"] as const;

const parseCount = (value: string, option: string, most: number): number => {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > most) {
    throw usage(`${option} is a number from 1 to ${String(most)}.`);
  }

  return count;
};

const parseShard = (value: string): { current: number; total: number } => {
  const [, current = "", total = ""] = /^(\d+)\/(\d+)$/.exec(value) ?? [];
  if (!(Number(current) >= 1 && Number(current) <= Number(total))) {
    throw usage("--shard looks like 1/4.");
  }

  return { current: Number(current), total: Number(total) };
};

const parseIds = (value: string): JourneyId[] => {
  const ids = [...new Set(value.split(","))];
  const unknown = ids.filter(id => !isJourneyId(id));
  if (unknown.length > 0) {
    throw usage(`Unknown journeys: ${unknown.join(", ")}.`);
  }

  return ids.filter(isJourneyId);
};

const parseOptions = async (signal: AbortSignal) => {
  const { positionals, values } = parseArgs({
    allowNegative: true,
    allowPositionals: true,
    options: {
      base: { type: "string" },
      browsers: { type: "string" },
      budget: { type: "string" },
      candidate: { type: "string" },
      "candidate-digest": { type: "string" },
      cold: { default: false, type: "boolean" },
      "created-at": { type: "string" },
      database: { default: "auto", type: "string" },
      deadline: { default: "20", type: "string" },
      "deadline-at": { type: "string" },
      dev: { type: "boolean" },
      fault: { type: "string" },
      help: { default: false, short: "h", type: "boolean" },
      "first-runner-at": { type: "string" },
      from: { type: "string" },
      head: { type: "string" },
      ids: { type: "string" },
      keep: { default: false, type: "boolean" },
      output: { type: "string" },
      plan: { type: "string" },
      profile: { type: "string" },
      receipts: { type: "string" },
      recovery: { default: false, type: "boolean" },
      redis: { default: true, type: "boolean" },
      repeat: { default: "1", type: "string" },
      "run-id": { type: "string" },
      shard: { type: "string" },
      shards: { type: "string" },
      "skip-build": { default: false, type: "boolean" },
      tier: { type: "string" },
      workers: { default: "2", type: "string" },
    },
  });
  const [command = "", ...rest] = positionals;
  if (values.help) return null;
  if (!Object.hasOwn(COMMANDS, command) || rest.length > 0) {
    throw usage(`Unknown command "${positionals.join(" ")}".`);
  }
  const profile = values.profile ?? PROFILE_NAMES[0];
  if (!isProfileName(profile)) {
    throw usage(`--profile must be one of ${PROFILE_NAMES.join(", ")}.`);
  }
  if (
    values.from !== undefined &&
    !/^\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?$/.test(values.from)
  ) {
    throw usage("--from is an exact version, such as 2.0.0-canary.17.");
  }
  if (
    values.fault !== undefined &&
    command !== "install" &&
    command !== "upgrade"
  ) {
    throw usage("--fault only works with verify:install and verify:upgrade.");
  }
  const minutes = Number(values.deadline);
  if (!(minutes > 0 && minutes <= 120)) {
    throw usage("--deadline is a number of minutes up to 120.");
  }
  // An absolute end, shared by every job of a pull request: a job that starts
  // late has less time, not a fresh budget.
  const deadlineAt = values["deadline-at"];
  if (deadlineAt !== undefined && !/^\d{13}$/.test(deadlineAt)) {
    throw usage("--deadline-at is a Unix time in milliseconds.");
  }
  if (deadlineAt !== undefined && ["full", "matrix"].includes(command)) {
    throw usage("--deadline-at only works with a command that is one run.");
  }
  const remainingMs =
    deadlineAt === undefined ? Infinity : Number(deadlineAt) - Date.now();
  if (remainingMs <= 0) {
    throw new VerificationError(
      "timeout",
      `The time budget ended ${String(Math.round(-remainingMs / 1000))}s before this job started. Nothing ran.`,
    );
  }
  const runId = values["run-id"] ?? newRunId();
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(runId)) {
    throw usage("--run-id takes letters, digits and dashes.");
  }

  const options: Options = {
    base: values.base,
    ...(values.budget === undefined
      ? {}
      : { budgetSeconds: parseCount(values.budget, "--budget", 86_400) }),
    candidateDigest: values["candidate-digest"],
    createdAt: values["created-at"],
    firstRunnerAt: values["first-runner-at"],
    head: values.head,
    output: values.output === undefined ? undefined : resolve(values.output),
    plan: values.plan === undefined ? undefined : resolve(values.plan),
    receipts:
      values.receipts === undefined ? undefined : resolve(values.receipts),
    ...(values.shards === undefined
      ? {}
      : { shards: parseCount(values.shards, "--shards", 8) }),
    ...(values.browsers === undefined
      ? {}
      : {
          browsers: values.browsers
            .split(",")
            .map(name => oneOf(name, BROWSERS, "--browsers")),
        }),
    ...(values.dev === undefined ? {} : { dev: values.dev }),
    ...(values.from === undefined ? {} : { from: values.from }),
    ...(values.ids === undefined ? {} : { ids: parseIds(values.ids) }),
    ...(values.shard === undefined ? {} : { shard: parseShard(values.shard) }),
    ...(values.tier === undefined
      ? {}
      : { tier: oneOf(values.tier, TIERS, "--tier") }),
    repeat: parseCount(values.repeat, "--repeat", 10),
    workers: parseCount(values.workers, "--workers", 16),
    candidate:
      values.candidate === undefined ? undefined : resolve(values.candidate),
    cold: values.cold,
    database: oneOf(values.database, DATABASES, "--database"),
    deadlineMs: Math.min(minutes * 60_000, remainingMs),
    fault:
      values.fault === undefined ? undefined : await parseFault(values.fault),
    keep: values.keep,
    profile,
    profileGiven: values.profile !== undefined,
    recovery: values.recovery,
    redis: values.redis,
    root: ROOT,
    runId,
    signal,
    skipBuild: values["skip-build"],
  };

  return { options, run: COMMANDS[command] };
};

const main = async (): Promise<number> => {
  const interruption = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (interruption.signal.aborted) return;
      console.error(`\n${signal}: stopping and cleaning up...`);
      interruption.abort(
        new VerificationError("interrupted", `Stopped by ${signal}.`),
      );
    });
  }

  const parsed = await parseOptions(interruption.signal);
  if (parsed === null) {
    console.log(HELP);

    return 0;
  }

  return parsed.run(parsed.options);
};

main().then(
  code => {
    process.exit(code);
  },
  (error: unknown) => {
    const wrongOptions =
      (error instanceof VerificationError && error.reason === "usage") ||
      (error instanceof TypeError &&
        String((error as { code?: string }).code).startsWith("ERR_PARSE_ARGS"));
    console.error(
      `❌ ${error instanceof Error ? error.message : String(error)}`,
    );
    if (error instanceof VerificationError) {
      error.details.forEach(line => {
        console.error(`    ${line}`);
      });
    }
    if (wrongOptions) console.error(`\n${HELP}`);
    const interrupted =
      error instanceof VerificationError && error.reason === "interrupted";
    process.exit(wrongOptions ? 2 : interrupted ? 130 : 1);
  },
);
