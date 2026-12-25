/**
 * Decides whether a revision passed. Pure, and suspicious by design: whatever
 * the plan asks for and no receipt proves is a problem, also when every job is
 * green.
 */
import type { JourneyReport } from "../../../e2e/reporter.ts";
import type { Result } from "../report.ts";
import type { Case, Plan } from "./plan.ts";

/** What one job uploaded. */
export interface Receipt {
  /** The folder it was downloaded into. */
  folder: string;
  journeys: JourneyReport | null;
  result: null | Pick<
    Result,
    | "candidate"
    | "durationMs"
    | "failure"
    | "kind"
    | "outcome"
    | "profile"
    | "teardown"
  >;
}

export interface Clock {
  /** The latest a result may arrive, as milliseconds after `createdAt`. */
  budgetMs: number;
  /** When GitHub created the run, not when a machine picked it up. */
  createdAt: number;
  /** When the first job got a machine. */
  firstRunnerAt: null | number;
  now: number;
}

export type ProblemKind =
  | "candidate-mixed"
  | "cleanup-failed"
  | "install-failed"
  | "install-missing"
  | "job-failed"
  | "journey-duplicated"
  | "journey-failed"
  | "journey-missing"
  | "journey-skipped"
  | "journey-unexpected"
  | "over-budget"
  | "queued-too-long"
  | "shard-failed"
  | "shard-missing"
  | "upgrade-failed"
  | "upgrade-missing";

export interface Problem {
  details: string[];
  kind: ProblemKind;
  message: string;
}

export interface Verdict {
  counts: {
    blocked: number;
    expected: number;
    failed: number;
    missing: number;
    passed: number;
    skipped: number;
  };
  elapsedMs: null | number;
  outcome: "failed" | "passed";
  problems: Problem[];
  queueMs: null | number;
}

export const shardFolder = (index: number): string =>
  `shard-${String(index + 1)}`;

const minutes = (ms: number): string =>
  `${String(Math.floor(ms / 60_000))}m ${String(Math.round((ms % 60_000) / 1000))}s`;

export const judge = ({
  candidateDigest,
  clock,
  jobs,
  plan,
  receipts,
}: {
  /** Digest of the `candidate.json` this run packed. */
  candidateDigest: null | string;
  /** Unset when the run has no time limit. */
  clock: Clock | null;
  /** `needs.<job>.result` of every job this verdict waited for. */
  jobs: Readonly<Record<string, string>>;
  plan: Plan;
  receipts: readonly Receipt[];
}): Verdict => {
  const problems: Problem[] = [];
  const report = (
    kind: ProblemKind,
    message: string,
    details: string[] = [],
  ) => {
    problems.push({ details, kind, message });
  };
  const counts = {
    blocked: 0,
    expected: plan.cases.length,
    failed: 0,
    missing: 0,
    passed: 0,
    skipped: 0,
  };

  const planned: Record<string, boolean> = {
    install: plan.installs.length > 0,
    journeys: plan.cases.length > 0,
    // A release hands over the packages it wants to publish. Without them a
    // skipped pack job leaves no digest.
    pack: !candidateDigest,
    upgrade: plan.upgrade.run,
  };
  for (const [job, result] of Object.entries(jobs)) {
    if (result === "success") continue;
    if (result === "skipped" && planned[job] === false) continue;
    report(
      "job-failed",
      result === "skipped"
        ? `The ${job} job was skipped although the plan needs it.`
        : `The ${job} job ended with "${result}".`,
    );
  }

  const seen = new Map<Case, number>();
  plan.shards.forEach((cases, index) => {
    const folder = shardFolder(index);
    const receipt = receipts.find(item => item.folder === folder);
    if (!receipt?.journeys || !receipt.result) {
      counts.missing += cases.length;
      report(
        "shard-missing",
        `Shard ${String(index + 1)} of ${String(plan.shards.length)} left no complete result.`,
        cases,
      );

      return;
    }
    const wanted = new Set<string>(cases);
    const observed = receipt.journeys.journeys.map(({ browser, id }) => ({
      name: `${id}/${browser}` as Case,
    }));
    observed.forEach(({ name }) => {
      seen.set(name, (seen.get(name) ?? 0) + 1);
    });
    const missing = cases.filter(
      name => !observed.some(item => item.name === name),
    );
    if (missing.length > 0) {
      counts.missing += missing.length;
      report("journey-missing", `${folder} never ran some of its journeys.`, [
        ...missing,
        ...receipt.journeys.errors,
      ]);
    }
    const unexpected = observed
      .map(({ name }) => name)
      .filter(name => !wanted.has(name));
    if (unexpected.length > 0) {
      report(
        "journey-unexpected",
        `${folder} ran journeys the plan gave to nobody or to another shard.`,
        unexpected,
      );
    }
    for (const { browser, failure, id, status } of receipt.journeys.journeys) {
      if (status === "passed") counts.passed += 1;
      if (status === "skipped") {
        counts.skipped += 1;
        report("journey-skipped", `${id} was skipped in ${browser}.`);
      }
      if (status === "failed") {
        if (failure?.kind === "prerequisite") counts.blocked += 1;
        else counts.failed += 1;
        report("journey-failed", `${id} failed in ${browser}.`, [
          `phase: ${failure?.phase ?? "before the first one"}`,
          ...(failure?.message.split("\n").slice(0, 12) ?? []),
          `repeat it: bun run e2e:selected --ids ${id} --browsers ${browser}`,
        ]);
      }
    }
    // Journeys that failed are already reported one by one.
    if (
      receipt.result.outcome !== "passed" &&
      receipt.journeys.journeys.every(({ status }) => status === "passed")
    ) {
      report(
        "shard-failed",
        `${folder} failed: ${receipt.result.failure?.message ?? "no reason recorded"}`,
        receipt.result.failure?.details.slice(0, 12),
      );
    }
  });
  const repeated = [...seen].filter(([, times]) => times > 1);
  if (repeated.length > 0) {
    report(
      "journey-duplicated",
      "Some journeys have more than one result.",
      repeated.map(([name, times]) => `${name}: ${String(times)}`),
    );
  }

  for (const { profile } of plan.installs) {
    const result = receipts.find(
      item =>
        item.folder === `install-${profile}` &&
        item.result?.profile === profile,
    )?.result;
    if (!result) {
      report("install-missing", `No result for the ${profile} installation.`);
    } else if (result.outcome !== "passed") {
      report(
        "install-failed",
        `The ${profile} installation failed: ${result.failure?.message ?? "no reason recorded"}`,
        result.failure?.details.slice(0, 12),
      );
    }
  }
  if (plan.upgrade.run) {
    const result = receipts.find(
      item => item.folder === "upgrade" && item.result?.kind === "upgrade",
    )?.result;
    if (!result) {
      report("upgrade-missing", "No result for the upgrade.");
    } else if (result.outcome !== "passed") {
      report(
        "upgrade-failed",
        `The upgrade failed: ${result.failure?.message ?? "no reason recorded"}`,
        result.failure?.details.slice(0, 12),
      );
    }
  }

  for (const { folder, result } of receipts) {
    if (result?.teardown.status === "failed") {
      report(
        "cleanup-failed",
        `${folder} left something behind.`,
        result.teardown.failed,
      );
    }
  }
  const digests = new Set(
    receipts.flatMap(({ result }) => result?.candidate?.digest ?? []),
  );
  if (candidateDigest !== null) digests.add(candidateDigest);
  if (digests.size > 1) {
    report(
      "candidate-mixed",
      "The jobs did not all test the same packages.",
      [...digests].map(digest => `sha256:${digest}`),
    );
  }

  const otherCommits = receipts.filter(
    ({ result }) =>
      result?.candidate && result.candidate.sha !== plan.candidateSha,
  );
  if (otherCommits.length > 0) {
    report(
      "candidate-mixed",
      `Some jobs tested packages from another commit than ${plan.candidateSha}.`,
      otherCommits.map(
        ({ folder, result }) => `${folder}: ${result?.candidate?.sha ?? ""}`,
      ),
    );
  }

  const queueMs =
    clock === null || clock.firstRunnerAt === null
      ? null
      : clock.firstRunnerAt - clock.createdAt;
  const elapsedMs = clock === null ? null : clock.now - clock.createdAt;
  if (clock !== null && elapsedMs !== null && elapsedMs > clock.budgetMs) {
    // Told apart, because only one of them can be fixed in this repository.
    const queued = queueMs !== null && elapsedMs - queueMs <= clock.budgetMs;
    report(
      queued ? "queued-too-long" : "over-budget",
      `The result took ${minutes(elapsedMs)} of ${minutes(clock.budgetMs)}${queueMs === null ? "" : `, ${minutes(queueMs)} of it before the first runner started`}.`,
    );
  }

  return {
    counts,
    elapsedMs,
    outcome: problems.length === 0 ? "passed" : "failed",
    problems,
    queueMs,
  };
};
