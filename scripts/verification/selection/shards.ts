import type { Case } from "./plan.ts";

import { idOfCase } from "./plan.ts";

/** Seconds a journey takes, from `e2e/durations.json`. */
export type Durations = Readonly<Partial<Record<string, number>>>;

const MAX_SHARDS = 4;
/** Below this, another runner costs more than it saves: each one has to
 * install, build and migrate an app before its first journey. */
const SECONDS_PER_SHARD = 75;

const medianOf = (values: number[]): number =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 20;

/**
 * Splits the cases so that every shard takes about as long: the longest first,
 * each to the shard with the least work. A journey without a measurement counts
 * as an average one, so timings decide where a case runs, never whether.
 */
export const partition = (
  cases: readonly Case[],
  durations: Durations,
  wanted?: number,
): Case[][] => {
  const fallback = medianOf(
    Object.values(durations).filter(value => value !== undefined),
  );
  const weightOf = (name: Case) => durations[idOfCase(name)] ?? fallback;
  const total = cases.reduce((sum, name) => sum + weightOf(name), 0);
  const count = Math.min(
    cases.length,
    wanted ??
      Math.max(1, Math.min(MAX_SHARDS, Math.ceil(total / SECONDS_PER_SHARD))),
  );
  const shards = Array.from({ length: count }, () => ({
    cases: [] as Case[],
    seconds: 0,
  }));
  const ordered = cases.toSorted(
    (a, b) => weightOf(b) - weightOf(a) || a.localeCompare(b),
  );
  for (const name of ordered) {
    const lightest = shards.reduce((least, shard) =>
      shard.seconds < least.seconds ? shard : least,
    );
    lightest.cases.push(name);
    lightest.seconds += weightOf(name);
  }

  return shards.map(shard => shard.cases);
};
