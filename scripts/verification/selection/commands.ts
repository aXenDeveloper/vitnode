import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

import type { JourneyReport } from "../../../e2e/reporter.ts";
import type { Result } from "../report.ts";
import type { Plan } from "./plan.ts";
import type { Durations } from "./shards.ts";
import type { Clock, Receipt, Verdict } from "./verdict.ts";

import { VerificationError } from "../errors.ts";
import { commitOf, readDiff } from "./diff.ts";
import { planProblems, readPlan } from "./plan.ts";
import { selectEverything, selectForChanges } from "./select.ts";
import { judge } from "./verdict.ts";

const readDurations = async (root: string): Promise<Durations> =>
  JSON.parse(
    await readFile(join(root, "e2e/durations.json"), "utf8"),
  ) as Durations;

const cell = (text: string): string =>
  text.replaceAll("|", "\\|").replaceAll(/[\r\n]+/g, " ");
const code = (text: string): string => `\`${text.replaceAll("`", "'")}\``;

const planSummary = (plan: Plan): string[] => [
  "## What this revision has to pass",
  "",
  ...(plan.nothingToRun === null
    ? []
    : [`No browser or installation job: ${plan.nothingToRun}.`, ""]),
  ...(plan.fallback.length === 0
    ? []
    : [
        `Widened to everything a pull request can run: ${cell(plan.fallback.join("; "))}.`,
        "",
      ]),
  "| | |",
  "| --- | --- |",
  `| Tested commit | ${code(plan.candidateSha)} |`,
  ...(plan.range === null
    ? []
    : [
        `| Diff | ${code(plan.range.mergeBase ?? "unknown")} to ${code(plan.range.head)} |`,
      ]),
  `| Journeys | ${String(plan.cases.length)} on ${String(plan.shards.length)} runners |`,
  `| Clean installs | ${plan.installs.map(({ profile }) => profile).join(", ") || "none besides the journeys' own"} |`,
  `| Upgrade | ${plan.upgrade.run ? "yes" : "no"}: ${cell(plan.upgrade.reason)} |`,
  "",
  ...(plan.matched.length === 0
    ? []
    : [
        "| Rule | Why it matters | Changed paths |",
        "| --- | --- | --- |",
        ...plan.matched.map(
          ({ count, paths, reason, rule }) =>
            `| ${rule} | ${cell(reason)} | ${String(count)}: ${paths.map(path => code(cell(path))).join(", ")} |`,
        ),
        "",
      ]),
  ...plan.shards.map(
    (cases, index) => `${String(index + 1)}. ${cases.join(", ")}`,
  ),
  ...(plan.omitted.length === 0
    ? []
    : [
        "",
        `<details><summary>${String(plan.omitted.length)} journeys left out</summary>`,
        "",
        ...plan.omitted.map(({ id, reason }) => `- ${id}: ${reason}`),
        "",
        "</details>",
      ]),
  "",
];

/** Also on the run's page when GitHub Actions runs this. */
const publishSummary = async (lines: string[]): Promise<void> => {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) await appendFile(path, `${lines.join("\n")}\n`);
};

/** What the workflow builds its job matrix from: numbers and known names. */
const publishOutputs = async (plan: Plan): Promise<void> => {
  const path = process.env.GITHUB_OUTPUT;
  if (!path) return;
  const browsers = new Set(
    plan.cases.map(name =>
      name.endsWith("/mobile") ? "chromium" : name.split("/")[1],
    ),
  );
  const outputs = {
    browsers: [...browsers].join(" "),
    installs: JSON.stringify(plan.installs.map(({ profile }) => profile)),
    journeys: String(plan.cases.length > 0),
    shard_count: String(plan.shards.length),
    shards: JSON.stringify(plan.shards.map((_, index) => index + 1)),
    upgrade: String(plan.upgrade.run),
  };
  await appendFile(
    path,
    Object.entries(outputs)
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
};

export interface PlanOptions {
  /** Both unset: plan everything. */
  base?: string;
  head?: string;
  output?: string;
  root: string;
  shards?: number;
}

export const runPlan = async ({
  base,
  head,
  output,
  root,
  shards,
}: PlanOptions): Promise<number> => {
  const candidateSha = commitOf(root, "HEAD");
  const durations = await readDurations(root);
  const plan =
    base === undefined || head === undefined
      ? selectEverything({ candidateSha, durations, shards })
      : selectForChanges(
          readDiff(root, commitOf(root, base), commitOf(root, head)),
          { candidateSha, durations, shards },
        );
  const problems = planProblems(plan);
  if (problems.length > 0) {
    throw new VerificationError(
      "plan-invalid",
      "The selector made a plan it would refuse itself.",
      problems,
    );
  }

  const lines = planSummary(plan);
  if (output === undefined) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, `${JSON.stringify(plan, null, 2)}\n`);
    console.log(lines.join("\n"));
  }
  await publishSummary(lines);
  await publishOutputs(plan);

  return 0;
};

const readJsonFile = async <T>(path: string): Promise<null | T> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch {
    // A missing or cut-off receipt proves nothing, which is what null means.
    return null;
  }
};

/**
 * Artifacts are named `receipt-<attempt>-<part>`. A re-run repeats only the
 * jobs that failed, so the newest attempt of each part counts.
 */
export const newestReceipts = (
  folders: readonly string[],
): { folder: string; part: string }[] => {
  const newest = new Map<string, { attempt: number; folder: string }>();
  for (const folder of folders) {
    const [, attempt = "", part = ""] =
      /^receipt-(\d+)-(.+)$/.exec(folder) ?? [];
    if (part === "") continue;
    if (Number(attempt) > (newest.get(part)?.attempt ?? 0)) {
      newest.set(part, { attempt: Number(attempt), folder });
    }
  }

  return [...newest].map(([part, { folder }]) => ({ folder, part }));
};

const readReceipts = async (directory: string): Promise<Receipt[]> => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    () => [],
  );

  return Promise.all(
    newestReceipts(
      entries.filter(entry => entry.isDirectory()).map(({ name }) => name),
    ).map(async ({ folder, part }) => ({
      folder: part,
      journeys: await readJsonFile<JourneyReport>(
        join(directory, folder, "journeys/journeys.json"),
      ),
      result: await readJsonFile<Result>(
        join(directory, folder, "result.json"),
      ),
    })),
  );
};

const time = (ms: null | number): string =>
  ms === null ? "not measured" : `${(ms / 1000).toFixed(0)}s`;

const verdictSummary = (
  plan: Plan,
  { counts, elapsedMs, outcome, problems, queueMs }: Verdict,
  receipts: readonly Receipt[],
): string[] => [
  `## Verification ${outcome}`,
  "",
  ...problems.flatMap(({ details, kind, message }) => [
    `- **${kind}** ${cell(message)}`,
    ...details.slice(0, 20).map(line => `  - ${code(cell(line))}`),
  ]),
  ...(problems.length === 0 ? [] : [""]),
  "| Journeys | |",
  "| --- | ---: |",
  ...Object.entries(counts).map(
    ([name, count]) => `| ${name} | ${String(count)} |`,
  ),
  "",
  "| Time | |",
  "| --- | ---: |",
  `| waited for a runner | ${time(queueMs)} |`,
  `| from the start of the run to this verdict | ${time(elapsedMs)} |`,
  ...receipts
    .toSorted((a, b) => a.folder.localeCompare(b.folder))
    .map(
      ({ folder, result }) =>
        `| ${folder} | ${time(result?.durationMs ?? null)} |`,
    ),
  "",
  ...(plan.nothingToRun === null
    ? []
    : [`Nothing had to run: ${plan.nothingToRun}.`, ""]),
];

/** Milliseconds from an ISO time or a Unix time in milliseconds. */
const parseTime = (value: string, option: string): number => {
  const time = /^\d{13}$/.test(value) ? Number(value) : Date.parse(value);
  if (Number.isNaN(time)) {
    throw new VerificationError("usage", `${option} is not a time.`);
  }

  return time;
};

export interface VerdictOptions {
  budgetSeconds?: number;
  candidateDigest?: string;
  createdAt?: string;
  firstRunnerAt?: string;
  output?: string;
  plan: string;
  receipts: string;
}

/**
 * `NEEDS` holds GitHub's `toJSON(needs)`: it goes through the environment, so
 * no job output ever becomes part of a shell command.
 */
export const runVerdict = async (options: VerdictOptions): Promise<number> => {
  const plan = await readPlan(options.plan);
  const needs = JSON.parse(process.env.NEEDS ?? "{}") as Record<
    string,
    { result: string }
  >;
  const receipts = await readReceipts(options.receipts);
  const clock: Clock | null =
    options.createdAt === undefined || options.budgetSeconds === undefined
      ? null
      : {
          budgetMs: options.budgetSeconds * 1000,
          createdAt: parseTime(options.createdAt, "--created-at"),
          firstRunnerAt: options.firstRunnerAt
            ? parseTime(options.firstRunnerAt, "--first-runner-at")
            : null,
          now: Date.now(),
        };
  const verdict = judge({
    candidateDigest: options.candidateDigest ?? null,
    clock,
    jobs: Object.fromEntries(
      Object.entries(needs).map(([job, { result }]) => [job, result]),
    ),
    plan,
    receipts,
  });
  const lines = verdictSummary(plan, verdict, receipts);
  console.log(lines.join("\n"));
  await publishSummary(lines);
  if (options.output !== undefined) {
    await mkdir(dirname(options.output), { recursive: true });
    await writeFile(
      options.output,
      `${JSON.stringify({ formatVersion: 1, ...verdict }, null, 2)}\n`,
    );
  }

  return verdict.outcome === "passed" ? 0 : 1;
};
