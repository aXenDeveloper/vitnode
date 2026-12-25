import { readFile } from "node:fs/promises";

import type { Area, Browser, JourneyId } from "../../../e2e/catalog.ts";
import type { ProfileName } from "../profiles.ts";

import { browsersOf, isJourneyId } from "../../../e2e/catalog.ts";
import { VerificationError } from "../errors.ts";
import { isProfileName } from "../profiles.ts";

export const PLAN_FORMAT_VERSION = 1;

/** One journey in one browser: what a shard runs and the verdict counts. */
export type Case = `${JourneyId}/${Browser}`;

export interface Match {
  /** How many changed paths the rule matched. */
  count: number;
  /** The first few of them. */
  paths: string[];
  reason: string;
  rule: string;
}

/** `plan.json`: what a revision has to pass, written before anything runs. */
export interface Plan {
  areas: {
    omitted: { area: Area; reason: string }[];
    selected: { area: Area; reasons: string[] }[];
  };
  cases: Case[];
  /** The commit that is tested. For a pull request, GitHub's merge commit. */
  candidateSha: string;
  /** Why the plan was widened to everything a pull request can run. */
  fallback: string[];
  formatVersion: typeof PLAN_FORMAT_VERSION;
  installs: { profile: ProfileName; reason: string }[];
  matched: Match[];
  /** Why no browser or installation job runs; `null` when they do. */
  nothingToRun: null | string;
  /** Journeys left out, and why. */
  omitted: { id: JourneyId; reason: string }[];
  range: null | { base: string; head: string; mergeBase: null | string };
  scope: "full" | "pull-request";
  /** A partition of `cases`: every case is in exactly one shard. */
  shards: Case[][];
  upgrade: { reason: string; run: boolean };
}

export const idOfCase = (name: Case): JourneyId =>
  name.slice(0, name.indexOf("/")) as JourneyId;

const isCase = (name: unknown): name is Case => {
  if (typeof name !== "string") return false;
  const [id, browser, ...rest] = name.split("/");

  return (
    rest.length === 0 &&
    isJourneyId(id) &&
    (browsersOf(id, "full") as readonly string[]).includes(browser)
  );
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every reason `value` is not a plan this code can trust. */
export const planProblems = (value: unknown): string[] => {
  if (!isRecord(value)) return ["not an object"];
  if (value.formatVersion !== PLAN_FORMAT_VERSION) {
    return [`formatVersion is ${JSON.stringify(value.formatVersion)}`];
  }
  const { cases, installs, nothingToRun, scope, shards, upgrade } = value;
  const problems: string[] = [];
  if (scope !== "full" && scope !== "pull-request") problems.push("scope");
  if (!/^[0-9a-f]{40}$/.test(String(value.candidateSha))) {
    problems.push("candidateSha");
  }
  if (!Array.isArray(cases) || !cases.every(isCase)) {
    return [...problems, "cases"];
  }
  if (new Set(cases).size !== cases.length) problems.push("a repeated case");
  if (
    !Array.isArray(shards) ||
    !shards.every(shard => Array.isArray(shard) && shard.length > 0) ||
    JSON.stringify((shards.flat() as string[]).toSorted()) !==
      JSON.stringify(cases.toSorted())
  ) {
    problems.push("shards are not a partition of the cases");
  }
  if (
    !Array.isArray(installs) ||
    !installs.every(
      item => isRecord(item) && isProfileName(String(item.profile)),
    )
  ) {
    problems.push("installs");
  }
  if (!isRecord(upgrade) || typeof upgrade.run !== "boolean") {
    problems.push("upgrade");
  }
  if (nothingToRun !== null && typeof nothingToRun !== "string") {
    problems.push("nothingToRun");
  }
  if ((nothingToRun === null) === (cases.length === 0)) {
    problems.push(
      cases.length === 0
        ? "no journey is selected and no reason is given"
        : "journeys are selected although there is nothing to run",
    );
  }

  return problems;
};

export const readPlan = async (path: string): Promise<Plan> => {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new VerificationError("plan-invalid", `${path} can't be read.`, [
      error instanceof Error ? error.message : String(error),
    ]);
  }
  const problems = planProblems(value);
  if (problems.length > 0) {
    throw new VerificationError(
      "plan-invalid",
      `${path} is not a usable plan.`,
      problems,
    );
  }

  return value as Plan;
};
