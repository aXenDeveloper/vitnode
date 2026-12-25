import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { ReasonCode } from "./errors.ts";

import { VerificationError } from "./errors.ts";

export const RESULT_FORMAT_VERSION = 1;

export type ResultKind = "install" | "journeys" | "matrix" | "upgrade";

interface Skipped {
  id: string;
  reason: string;
}

interface Check {
  id: string;
  observed: string;
}

interface Stage {
  durationMs: number;
  name: string;
  status: "failed" | "passed";
}

export interface Failure {
  details: string[];
  message: string;
  reason: ReasonCode;
  stage: null | string;
}

/** `result.json`. Paths are relative to the run's artifact directory. */
export interface Result {
  candidate: null | {
    digest: string;
    sha: string;
    version: string;
    /** Defects in the packages that do not stop this profile. */
    warnings: string[];
  };
  /** Checks that passed. A failed one ends the run and is in `failure`. */
  checks: Check[];
  database: null | { driver: string; version: string };
  durationMs: number;
  endedAt: string;
  evidence: string[];
  exitCode: number;
  failure: Failure | null;
  fault: null | string;
  formatVersion: typeof RESULT_FORMAT_VERSION;
  kind: ResultKind;
  outcome: "failed" | "passed";
  profile: string;
  registry: null | {
    /** Third-party tarballs served from the download cache: 0 is a cold run. */
    cached: number;
    candidate: number;
    downloaded: number;
    refused: string[];
  };
  runId: string;
  /** What this run did not check, and why. Never counted as a pass. */
  skipped: Skipped[];
  stages: Stage[];
  startedAt: string;
  teardown: { failed: string[]; status: "failed" | "kept" | "passed" };
  title: string;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

export const toFailure = (error: unknown, stage: null | string): Failure =>
  error instanceof VerificationError
    ? {
        details: error.details,
        message: error.message,
        reason: error.reason,
        stage,
      }
    : {
        details:
          error instanceof Error && error.stack !== undefined
            ? error.stack.split("\n").slice(1, 6)
            : [],
        message: error instanceof Error ? error.message : String(error),
        reason: "unexpected",
        stage,
      };

/** Times the stages of one run and collects what each of them proved. */
export const createRecorder = ({ signal }: { signal: AbortSignal }) => {
  const checks: Check[] = [];
  const skipped: Skipped[] = [];
  const stages: Stage[] = [];
  let failedStage: null | string = null;

  return {
    check: (id: string, observed: string): void => {
      checks.push({ id, observed });
      console.log(`    ✔ ${id}: ${observed}`);
    },
    checks,
    failedStage: () => failedStage,
    skip: (id: string, reason: string): void => {
      skipped.push({ id, reason });
      console.log(`    - ${id} skipped: ${reason}`);
    },
    skipped,
    /** Runs `task` with a signal that ends at `budgetMs` or with the run. */
    stage: async <T>(
      name: string,
      budgetMs: number,
      task: (signal: AbortSignal) => Promise<T>,
    ): Promise<T> => {
      const startedAt = performance.now();
      const budget = new AbortController();
      const timer = setTimeout(() => {
        budget.abort(
          new VerificationError(
            "timeout",
            `"${name}" did not finish within ${seconds(budgetMs)}.`,
          ),
        );
      }, budgetMs);
      const finish = (status: Stage["status"]) => {
        clearTimeout(timer);
        const durationMs = Math.round(performance.now() - startedAt);
        stages.push({ durationMs, name, status });
        console.log(
          `  ${status === "passed" ? "✔" : "✖"} ${name} (${seconds(durationMs)})`,
        );
      };

      console.log(`  ▸ ${name}`);
      try {
        signal.throwIfAborted();
        const value = await task(AbortSignal.any([signal, budget.signal]));
        finish("passed");

        return value;
      } catch (error) {
        failedStage = name;
        finish("failed");
        throw error;
      }
    },
    stages,
  };
};

export type Recorder = ReturnType<typeof createRecorder>;

const summaryOf = (result: Result): string => {
  const { candidate, database, failure, registry } = result;

  return [
    `# ${result.title}${result.fault === null ? "" : " with an injected fault"}: ${result.outcome}`,
    "",
    `| | |`,
    `| --- | --- |`,
    `| Run | \`${result.runId}\` |`,
    `| Profile | \`${result.profile}\` |`,
    ...(result.fault === null
      ? []
      : [`| Injected fault | \`${result.fault}\` |`]),
    ...(candidate === null
      ? []
      : [
          `| Candidate | \`${candidate.version}\` from \`${candidate.sha}\` |`,
          `| Manifest | \`sha256:${candidate.digest}\` |`,
          ...candidate.warnings.map(warning => `| Warning | ${warning} |`),
        ]),
    ...(database === null
      ? []
      : [`| PostgreSQL | ${database.version} (${database.driver}) |`]),
    ...(registry === null
      ? []
      : [
          `| Third-party tarballs | ${String(registry.downloaded)} downloaded, ${String(registry.cached)} from the cache |`,
        ]),
    `| Duration | ${seconds(result.durationMs)} |`,
    `| Cleanup | ${result.teardown.status} |`,
    ...(failure === null
      ? []
      : [
          "",
          `**${failure.reason}** in \`${failure.stage ?? "setup"}\`: ${failure.message}`,
          "",
          "```txt",
          ...failure.details.map(line => line.replaceAll("```", "'''")),
          "```",
        ]),
    "",
    "| Stage | Status | Time |",
    "| --- | --- | ---: |",
    ...result.stages.map(
      ({ durationMs, name, status }) =>
        `| ${name} | ${status} | ${seconds(durationMs)} |`,
    ),
    "",
    "| Check | Observed |",
    "| --- | --- |",
    ...result.checks.map(
      ({ id, observed }) =>
        `| \`${id}\` | ${observed.replaceAll("|", "\\|")} |`,
    ),
    ...(result.skipped.length === 0
      ? []
      : [
          "",
          "| Not checked | Why |",
          "| --- | --- |",
          ...result.skipped.map(
            ({ id, reason }) => `| \`${id}\` | ${reason} |`,
          ),
        ]),
    "",
  ].join("\n");
};

/** Writes `result.json` and the same facts as `summary.md`. */
export const writeResult = async (
  directory: string,
  result: Result,
): Promise<void> => {
  await writeFile(
    join(directory, "result.json"),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  await writeFile(join(directory, "summary.md"), summaryOf(result));
};
