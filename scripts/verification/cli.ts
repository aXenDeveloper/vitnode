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

import type { ReasonCode } from "./errors.ts";
import type { Fault, InstallOptions } from "./install.ts";

import { throwIfAborted, VerificationError } from "./errors.ts";
import { artifactDirectory, buildPackages, runInstall } from "./install.ts";
import { packCandidate, readReleasePackages } from "./packages/candidate.ts";
import { isProfileName, PROFILE_NAMES, profileOf } from "./profiles.ts";
import {
  cleanupRun,
  createRunState,
  createWorkDirectory,
  listStaleRuns,
} from "./runtime/run-state.ts";

const ROOT = resolve(__dirname, "../..");
const DATABASES = ["auto", "docker", "native"] as const;
const FAULTS = ["substitute", "withhold"] as const;

const HELP = `Usage: bun run verify:<command> [options]

Commands
  verify:install    Pack, scaffold, install and start a fresh project
  verify:controls   Break the candidate on purpose and check it is caught
  verify:pack       Only build and pack, for --candidate
  verify:cleanup    Remove what a killed run left behind

Options
  --profile <name>          ${PROFILE_NAMES.map(name => `${name}: ${profileOf(name).summary}`).join("\n                            ")}
  --candidate <folder>      Test tarballs that are already packed
  --skip-build              Pack the current dist folders without building
  --database <driver>       auto (default), docker or native
  --fault <kind>:<package>  withhold or substitute one package (install only)
  --cold                    Ignore the shared download cache
  --deadline <minutes>      Stop the whole run after this long (default 20)
  --run-id <id>             Name of the report folder in .verification/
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

const COMMANDS: Record<string, (options: InstallOptions) => Promise<number>> = {
  cleanup: runCleanup,
  controls: runControls,
  install: async options => (await runInstall(options)).exitCode,
  pack: runPack,
};

const parseOptions = async (signal: AbortSignal) => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      candidate: { type: "string" },
      cold: { default: false, type: "boolean" },
      database: { default: "auto", type: "string" },
      deadline: { default: "20", type: "string" },
      fault: { type: "string" },
      help: { default: false, short: "h", type: "boolean" },
      keep: { default: false, type: "boolean" },
      profile: { default: PROFILE_NAMES[0], type: "string" },
      "run-id": { type: "string" },
      "skip-build": { default: false, type: "boolean" },
    },
  });
  const [command = "", ...rest] = positionals;
  if (values.help) return null;
  if (!Object.hasOwn(COMMANDS, command) || rest.length > 0) {
    throw usage(`Unknown command "${positionals.join(" ")}".`);
  }
  if (!isProfileName(values.profile)) {
    throw usage(`--profile must be one of ${PROFILE_NAMES.join(", ")}.`);
  }
  if (values.fault !== undefined && command !== "install") {
    throw usage("--fault only works with verify:install.");
  }
  const minutes = Number(values.deadline);
  if (!(minutes > 0 && minutes <= 120)) {
    throw usage("--deadline is a number of minutes up to 120.");
  }
  const runId = values["run-id"] ?? newRunId();
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(runId)) {
    throw usage("--run-id takes letters, digits and dashes.");
  }

  const options: InstallOptions = {
    candidate:
      values.candidate === undefined ? undefined : resolve(values.candidate),
    cold: values.cold,
    database: oneOf(values.database, DATABASES, "--database"),
    deadlineMs: minutes * 60_000,
    fault:
      values.fault === undefined ? undefined : await parseFault(values.fault),
    keep: values.keep,
    profile: values.profile,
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
