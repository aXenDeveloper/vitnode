import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { InstallOptions } from "../install.ts";
import type { Failure, Result, ResultKind } from "../report.ts";

import { createProject, runInstall, verifyDevBoot } from "../install.ts";
import { PROFILE_NAMES, type ProfileName, profileOf } from "../profiles.ts";
import {
  artifactDirectory,
  runSession,
  type Session,
  type SessionOptions,
} from "../session.ts";
import { verifyDocker } from "./docker.ts";
import { verifyInteractive } from "./interactive.ts";
import { verifyPlugin } from "./plugin.ts";
import { verifyProduction } from "./production.ts";
import { verifyRedis } from "./redis.ts";
import { verifyShapes } from "./shapes.ts";
import { verifySplit } from "./split.ts";
import { verifyWorker } from "./worker.ts";

export interface MatrixOptions extends SessionOptions {
  /** Every row when unset. */
  profiles?: readonly ProfileName[];
  /** Run the Redis-backed row as well. */
  redis: boolean;
}

const production = (name: ProfileName) => async (session: Session) => {
  const profile = profileOf(name);
  await verifyProduction(session, {
    profile,
    project: await createProject(session, profile),
  });
};

const ROWS: Record<ProfileName, (session: Session) => Promise<void>> = {
  api: production("api"),
  "bun-community": async session => {
    await production("bun-community")(session);
    session.skip("upgrade", "bun run verify:upgrade updates this shape");
  },
  "bun-core": async session => {
    const profile = profileOf("bun-core");
    const database = await verifyDevBoot(
      session,
      profile,
      await createProject(session, profile),
    );
    // A project of its own: a dev boot writes the migration a deployment has
    // to do without.
    const project = await createProject(session, profile, "production");
    await verifyProduction(session, { database, profile, project });
  },
  docker: verifyDocker,
  interactive: verifyInteractive,
  "node-blog": production("node-blog"),
  plugin: verifyPlugin,
  redis: verifyRedis,
  shapes: verifyShapes,
  "split-forum": verifySplit,
  worker: verifyWorker,
};

/** Rows with a faster check for `verify:install`, which pull requests run. */
const DEV_BOOT: readonly ProfileName[] = ["bun-core", "bun-community"];

/** Everything one profile has to pass. */
export const runProfile = async (
  options: InstallOptions,
  kind: ResultKind = "install",
): Promise<Result> =>
  kind === "install" && DEV_BOOT.includes(options.profile)
    ? runInstall(options)
    : runSession(
        { ...options, kind, title: `Profile ${options.profile}` },
        ROWS[options.profile],
      );

type RowOutcome = "blocked" | "failed" | "passed" | "skipped";

interface Row {
  durationMs: number;
  failure: Failure | null;
  notChecked: Result["skipped"];
  outcome: RowOutcome;
  profile: ProfileName;
  reproduce: string;
  /** The folder with the details, in `.verification/`. */
  run: null | string;
  stages: Result["stages"];
  summary: string;
}

const rowOf = (profile: ProfileName) => ({
  profile,
  reproduce: `bun run verify:matrix --profile ${profile}`,
  summary: profileOf(profile).summary,
});

/** Blocked: something this machine lacks kept the row from its end. */
const outcomeOf = ({ failure, outcome }: Result): RowOutcome =>
  failure?.reason === "prerequisite-missing" ? "blocked" : outcome;

const reasonOf = ({ failure, notChecked, outcome }: Row): string =>
  outcome === "skipped"
    ? (notChecked[0]?.reason ?? "")
    : failure === null
      ? ""
      : `${failure.reason} in “${failure.stage ?? "setup"}”: ${failure.message}`;

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

const cell = (text: string): string =>
  text.replaceAll("|", "\\|").replaceAll("\n", " ");

const reportOf = (runId: string, rows: readonly Row[]): string =>
  [
    `# Installation matrix ${runId}`,
    "",
    "| Profile | Outcome | Time | What it is | Reason |",
    "| --- | --- | ---: | --- | --- |",
    ...rows.map(
      row =>
        `| \`${row.profile}\` | ${row.outcome} | ${seconds(row.durationMs)} | ${cell(row.summary)} | ${cell(reasonOf(row))} |`,
    ),
    ...rows.flatMap(row => [
      "",
      `## ${row.profile}: ${row.outcome}`,
      "",
      `Run it alone with \`${row.reproduce}\`.${row.run === null ? "" : ` Details: [${row.run}](${row.run}/summary.md).`}`,
      ...(row.stages.length === 0
        ? []
        : [
            "",
            "| Stage | Status | Time |",
            "| --- | --- | ---: |",
            ...row.stages.map(
              ({ durationMs, name, status }) =>
                `| ${cell(name)} | ${status} | ${seconds(durationMs)} |`,
            ),
          ]),
      ...(row.notChecked.length === 0
        ? []
        : [
            "",
            "Not checked:",
            "",
            ...row.notChecked.map(({ id, reason }) => `- \`${id}\`: ${reason}`),
          ]),
    ]),
    "",
  ].join("\n");

/**
 * One row after the other, each a run of its own: a row that fails doesn't
 * keep the next one from running. Resolves with the exit status, which is 0
 * only when no row failed or was blocked.
 */
export const runMatrix = async (options: MatrixOptions): Promise<number> => {
  const { profiles, redis, root, runId } = options;
  // One row is reported where its run says, like any other run.
  if (profiles?.length === 1 && (redis || profiles[0] !== "redis")) {
    return (await runProfile({ ...options, profile: profiles[0] }, "matrix"))
      .exitCode;
  }

  let { candidate } = options;
  const rows: Row[] = [];
  let interrupted = false;
  // Seconds first, minutes after: a wrong shape shows up before any install.
  const names =
    profiles ??
    (["shapes", ...PROFILE_NAMES.filter(name => name !== "shapes")] as const);
  for (const profile of names) {
    if (profile === "redis" && !redis) {
      rows.push({
        ...rowOf(profile),
        durationMs: 0,
        failure: null,
        notChecked: [{ id: "redis", reason: "left out with --no-redis" }],
        outcome: "skipped",
        run: null,
        stages: [],
      });
      continue;
    }
    const run = `${runId}-${profile}`;
    const result = await runProfile(
      { ...options, candidate, profile, runId: run },
      "matrix",
    );
    console.log("");
    // Every row tests the same bytes, so only the first one packs them.
    if (result.candidate !== null) {
      candidate ??= join(artifactDirectory(root, run), "candidate");
    }
    rows.push({
      ...rowOf(profile),
      durationMs: result.durationMs,
      failure: result.failure,
      notChecked: result.skipped,
      outcome: outcomeOf(result),
      run,
      stages: result.stages,
    });
    if (result.exitCode === 130) {
      interrupted = true;
      break;
    }
  }

  const passed =
    !interrupted &&
    rows.some(({ outcome }) => outcome === "passed") &&
    rows.every(({ outcome }) => outcome === "passed" || outcome === "skipped");
  const directory = join(root, ".verification");
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, `${runId}-matrix.json`),
    `${JSON.stringify({ formatVersion: 1, interrupted, outcome: passed ? "passed" : "failed", rows, runId }, null, 2)}\n`,
  );
  await writeFile(join(directory, `${runId}-matrix.md`), reportOf(runId, rows));
  const marks = { blocked: "!", failed: "✖", passed: "✔", skipped: "-" };
  console.log("Matrix");
  rows.forEach(row => {
    const reason = reasonOf(row);
    console.log(
      `  ${marks[row.outcome]} ${row.profile} ${row.outcome} (${seconds(row.durationMs)})${reason === "" ? "" : `: ${reason}`}`,
    );
  });
  console.log(`Report: .verification/${runId}-matrix.md`);

  return interrupted ? 130 : passed ? 0 : 1;
};
