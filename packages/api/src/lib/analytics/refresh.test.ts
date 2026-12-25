import { describe, expect, it } from "vitest";

import type { ContentDatabase } from "@/content/server/service";

import {
  core_analytics_active_days,
  core_analytics_coverage,
} from "@/database/analytics";
import { createMemoryDb } from "@/tests/memory-db";

import { batchActiveDays, loadActiveDayWork } from "./active-days";
import { listAnalyticsDays } from "./range";
import { analyticsStatusOf } from "./refresh";

const NOW = new Date("2026-10-17T00:20:00.000Z");
const MINUTE = 60_000;

describe("loadActiveDayWork", () => {
  it("builds missing, marked and too early days, and drops uncovered ones", async () => {
    const row = (day: string, computedAt: string, dirtyAt?: string) => ({
      active1: 1,
      active30: 1,
      active7: 1,
      computedAt: new Date(computedAt),
      day,
      dirtyAt: dirtyAt ? new Date(dirtyAt) : null,
    });
    const { db } = createMemoryDb([
      [
        core_analytics_coverage,
        [{ series: "member_activity", startsOn: "2026-10-12", endsOn: null }],
      ],
      [
        core_analytics_active_days,
        [
          row("2026-10-11", "2026-10-13T00:00:00Z"),
          row("2026-10-12", "2026-10-13T01:00:00Z"),
          row("2026-10-13", "2026-10-15T00:00:00Z", "2026-10-16T00:00:00Z"),
          row("2026-10-14", "2026-10-15T01:07:00Z"),
          row("2026-10-16", "2026-10-17T00:07:00Z"),
        ],
      ],
    ]);

    expect(
      await loadActiveDayWork(db as unknown as ContentDatabase, NOW),
    ).toEqual({
      pending: ["2026-10-13", "2026-10-15", "2026-10-16"],
      stray: ["2026-10-11"],
      // Yesterday has numbers already; they are only counted once more.
      unbuilt: 2,
    });
  });
});

it("cuts days into batches no wider than one query reads", () => {
  const days = listAnalyticsDays({ end: "2026-03-05", start: "2026-01-01" });

  expect(batchActiveDays(days).map(batch => batch.length)).toEqual([30, 30, 4]);
  expect(batchActiveDays(["2026-01-01", "2026-01-30", "2026-01-31"])).toEqual([
    ["2026-01-01", "2026-01-30"],
    ["2026-01-31"],
  ]);
  expect(batchActiveDays([])).toEqual([]);
});

describe("analyticsStatusOf", () => {
  const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);

  it.each([
    ["ok", { failedAt: null, refreshedAt: ago(10), unbuilt: 0 }],
    ["pending", { failedAt: null, refreshedAt: null, unbuilt: 0 }],
    ["pending", { failedAt: null, refreshedAt: ago(10), unbuilt: 3 }],
    ["stale", { failedAt: null, refreshedAt: ago(61), unbuilt: 3 }],
    ["failed", { failedAt: ago(1), refreshedAt: ago(10), unbuilt: 0 }],
  ] as const)("is %s for %o", (state, input) => {
    expect(analyticsStatusOf({ now: NOW, ...input }).state).toBe(state);
  });
});
