/**
 * Turns changed paths into a plan. Pure: git, the clock and the file system
 * stay outside, so every decision can be checked with a list of paths.
 */
import type { Area, JourneyId } from "../../../e2e/catalog.ts";
import type { ProfileName } from "../profiles.ts";
import type { Rule } from "./ownership.ts";
import type { Case, Match, Plan } from "./plan.ts";
import type { Durations } from "./shards.ts";

import {
  AREAS,
  browsersOf,
  JOURNEY_IDS,
  journeyOf,
  journeysOf,
} from "../../../e2e/catalog.ts";
import { PROFILE_NAMES } from "../profiles.ts";
import { BROAD, RULES } from "./ownership.ts";
import { PLAN_FORMAT_VERSION } from "./plan.ts";
import { partition } from "./shards.ts";

/** One entry of the diff. A rename or copy counts for both of its paths. */
export interface Change {
  from?: string;
  path: string;
  status: "A" | "C" | "D" | "M" | "R" | "T";
}

export interface Diff {
  changes: Change[];
  /** Why the diff can't be trusted to be complete. */
  doubts: string[];
  range: NonNullable<Plan["range"]>;
}

const SHOWN_PATHS = 5;

/** The journeys a pull request runs for an area: a feature that only has
 * journeys of the full tier still gets those. */
const journeysOfArea = (area: Area): JourneyId[] => {
  const owned = JOURNEY_IDS.filter(id => journeyOf(id).areas.includes(area));
  const bounded = owned.filter(id => journeyOf(id).tier !== "full");

  return bounded.length > 0 ? bounded : owned;
};

const casesOf = (ids: ReadonlySet<JourneyId>): Case[] =>
  JOURNEY_IDS.filter(id => ids.has(id)).map((id): Case => `${id}/chromium`);

const matchPaths = (paths: readonly string[], rules: readonly Rule[]) => {
  const matched = new Map<string, { paths: string[]; rule: Rule }>();
  const unowned: string[] = [];
  for (const path of paths) {
    const matching = rules.filter(rule => rule.matches(path));
    const sole = matching.find(rule => rule.sole);
    const owners = sole ? [sole] : matching;
    if (owners.length === 0) unowned.push(path);
    for (const rule of owners) {
      const entry = matched.get(rule.id) ?? { paths: [], rule };
      entry.paths.push(path);
      matched.set(rule.id, entry);
    }
  }

  return { matched: [...matched.values()], unowned };
};

export const selectForChanges = (
  { changes, doubts, range }: Diff,
  {
    candidateSha,
    durations,
    rules = RULES,
    shards,
  }: {
    candidateSha: string;
    durations: Durations;
    rules?: readonly Rule[];
    shards?: number;
  },
): Plan => {
  const paths = [
    ...new Set(
      changes.flatMap(({ from, path }) =>
        from === undefined ? [path] : [from, path],
      ),
    ),
  ].sort();
  const { matched, unowned } = matchPaths(paths, rules);
  const shown = (list: string[]) =>
    list.length > SHOWN_PATHS
      ? [
          ...list.slice(0, SHOWN_PATHS),
          `and ${String(list.length - SHOWN_PATHS)} more`,
        ]
      : list;

  const fallback = [
    ...doubts,
    ...(paths.length === 0 && doubts.length === 0
      ? ["the diff is empty, which a pull request never is"]
      : []),
    ...(unowned.length > 0
      ? [`no rule owns ${shown(unowned).join(", ")}`]
      : []),
  ];
  const broadRules = matched.filter(({ rule }) => rule.effect.areas === BROAD);
  const broad = fallback.length > 0 || broadRules.length > 0;
  const base = {
    candidateSha,
    fallback,
    formatVersion: PLAN_FORMAT_VERSION as typeof PLAN_FORMAT_VERSION,
    matched: matched.map(({ paths: found, rule }): Match => ({
      count: found.length,
      paths: shown(found),
      reason: rule.reason,
      rule: rule.id,
    })),
    range,
    scope: "pull-request" as const,
  };

  if (fallback.length === 0 && matched.every(({ rule }) => rule.effect.prose)) {
    const reason = "only documentation changed that nothing executes or ships";

    return {
      ...base,
      areas: {
        omitted: AREAS.map(area => ({ area, reason })),
        selected: [],
      },
      cases: [],
      installs: [],
      nothingToRun: reason,
      omitted: JOURNEY_IDS.map(id => ({ id, reason })),
      shards: [],
      upgrade: { reason, run: false },
    };
  }

  const reasonsOf = (area: Area): string[] => [
    ...fallback,
    ...matched
      .filter(
        ({ rule }) =>
          rule.effect.areas === BROAD || rule.effect.areas?.includes(area),
      )
      .map(({ rule }) => rule.reason),
  ];
  const selected = AREAS.map(area => ({
    area,
    reasons: reasonsOf(area),
  })).filter(({ reasons }) => reasons.length > 0);
  // A path can't name a journey that doesn't exist: the deleted spec of a
  // removed journey has nothing left to run.
  const edited = JOURNEY_IDS.filter(id =>
    paths.includes(`e2e/journeys/${id.toLowerCase()}.journey.ts`),
  );
  const ids = new Set<JourneyId>([
    ...journeysOf(broad ? "pr" : "smoke"),
    ...selected.flatMap(({ area }) => journeysOfArea(area)),
    ...edited,
  ]);
  const cases = casesOf(ids);

  const installs = new Map<ProfileName, string>();
  for (const { rule } of matched) {
    for (const profile of rule.effect.installs ?? []) {
      installs.set(profile, installs.get(profile) ?? rule.reason);
    }
  }
  if (fallback.length > 0 && !installs.has("bun-core")) {
    installs.set("bun-core", fallback[0]);
  }
  const upgradeReason =
    fallback[0] ?? matched.find(({ rule }) => rule.effect.upgrade)?.rule.reason;

  return {
    ...base,
    areas: {
      omitted: AREAS.filter(
        area => !selected.some(entry => entry.area === area),
      ).map(area => ({ area, reason: "nothing it depends on changed" })),
      selected,
    },
    cases,
    installs: [...installs].map(([profile, reason]) => ({ profile, reason })),
    nothingToRun: null,
    omitted: JOURNEY_IDS.filter(id => !ids.has(id)).map(id => ({
      id,
      reason:
        broad || selected.some(({ area }) => journeyOf(id).areas.includes(area))
          ? "runs in the weekly and release verification"
          : "nothing it depends on changed",
    })),
    shards: partition(cases, durations, shards),
    upgrade:
      upgradeReason === undefined
        ? { reason: "no schema, package or setup change", run: false }
        : { reason: upgradeReason, run: true },
  };
};

/** Everything, without looking at a diff: weekly, by hand and for a release. */
export const selectEverything = ({
  candidateSha,
  durations,
  shards,
}: {
  candidateSha: string;
  durations: Durations;
  shards?: number;
}): Plan => {
  const reason = "full verification never selects";
  const cases = JOURNEY_IDS.flatMap(id =>
    browsersOf(id, "full").map((browser): Case => `${id}/${browser}`),
  );

  return {
    areas: {
      omitted: [],
      selected: AREAS.map(area => ({ area, reasons: [reason] })),
    },
    candidateSha,
    cases,
    fallback: [],
    formatVersion: PLAN_FORMAT_VERSION,
    installs: PROFILE_NAMES.map(profile => ({ profile, reason })),
    matched: [],
    nothingToRun: null,
    omitted: [],
    range: null,
    scope: "full",
    shards: partition(cases, durations, shards),
    upgrade: { reason, run: true },
  };
};
