import { describe, expect, it } from "vitest";

import type { ContentDatabase } from "@/content/server/service";

import {
  core_analytics_coverage,
  core_analytics_state,
} from "@/database/analytics";
import { createMemoryDb } from "@/tests/memory-db";

import {
  type AnalyticsCoverageInterval,
  clipCoverage,
  closeCoverage,
  coveredSince,
  coverageOf,
  isCoveredDay,
  loadAnalyticsCoverage,
  openCoverage,
} from "./coverage";

const interval = (
  start: string,
  end: null | string,
  series: AnalyticsCoverageInterval["series"] = "member_activity",
): AnalyticsCoverageInterval => ({ end, series, start });

const GAPPED = [
  interval("2026-10-20", null),
  interval("2026-10-01", "2026-10-10"),
  // A demo run's, over the collector's own.
  interval("2026-10-05", "2026-10-12"),
];

describe("coverageOf", () => {
  it.each([
    ["2026-10-01", "2026-10-12", "full"],
    ["2026-10-10", "2026-10-20", "partial"],
    ["2026-10-13", "2026-10-19", "none"],
    ["2026-09-01", "2026-09-30", "none"],
    ["2026-09-30", "2026-10-01", "partial"],
    ["2026-10-20", "2026-12-31", "full"],
  ] as const)("%s..%s is %s", (start, end, expected) => {
    expect(coverageOf(GAPPED, "member_activity", { end, start })).toBe(
      expected,
    );
    expect(coverageOf(GAPPED, "content_views", { end, start })).toBe("none");
  });

  it("forgets the days that were purged", () => {
    const kept = clipCoverage(GAPPED, "2026-10-11");

    expect(coveredSince(GAPPED, "member_activity")).toBe("2026-10-01");
    expect(coveredSince(kept, "member_activity")).toBe("2026-10-11");
    expect(isCoveredDay(kept, "member_activity", "2026-10-10")).toBe(false);
    expect(isCoveredDay(kept, "member_activity", "2026-10-12")).toBe(true);
    expect(coveredSince(kept, "content_views")).toBeNull();
  });
});

describe("openCoverage and closeCoverage", () => {
  const setup = () => {
    const { db, rows } = createMemoryDb([
      [core_analytics_coverage, []],
      [core_analytics_state, []],
    ]);
    // The advisory lock is raw SQL; one memory database has nobody to lock out.
    const transaction = async (run: (tx: object) => Promise<unknown>) =>
      await db.transaction(async tx =>
        run({ ...(tx as object), execute: async () => Promise.resolve([]) }),
      );

    return {
      db: { ...db, transaction } as unknown as ContentDatabase,
      views: () =>
        rows(core_analytics_coverage)
          .filter(row => row.series === "content_views")
          .map(row => [row.startsOn, row.endsOn]),
    };
  };
  const at = (day: string) => new Date(`${day}T15:00:00.000Z`);

  it("covers whole days only, and a pause is a gap", async () => {
    const { db, views } = setup();

    await openCoverage(db, at("2026-10-01"));
    await openCoverage(db, at("2026-10-05"));
    expect(views()).toEqual([["2026-10-02", null]]);

    await closeCoverage(db, at("2026-10-08"));
    await closeCoverage(db, at("2026-10-09"));
    await openCoverage(db, at("2026-10-10"));
    expect(views()).toEqual([
      ["2026-10-02", "2026-10-07"],
      ["2026-10-11", null],
    ]);
    expect(await loadAnalyticsCoverage(db)).toHaveLength(4);
  });

  it("drops an interval that never had a whole day", async () => {
    const { db, views } = setup();

    await openCoverage(db, at("2026-10-01"));
    await closeCoverage(db, at("2026-10-02"));

    expect(views()).toEqual([]);
  });
});
