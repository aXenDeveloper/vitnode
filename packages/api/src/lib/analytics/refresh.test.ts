import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentDatabase } from "@/content/server/service";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_analytics_active_days,
  core_analytics_coverage,
  core_analytics_state,
} from "@/database/analytics";
import { createMemoryDb } from "@/tests/memory-db";

import { batchActiveDays, loadActiveDayWork } from "./active-days";
import { listAnalyticsDays } from "./range";
import {
  analyticsStatusOf,
  loadAnalyticsStatus,
  runAnalyticsReconcile,
  runAnalyticsRefresh,
} from "./refresh";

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
    ["pending", { failedAt: null, refreshedAt: null, unbuilt: 1 }],
    ["stale", { failedAt: null, refreshedAt: null, unbuilt: 2 }],
    ["pending", { failedAt: null, refreshedAt: ago(10), unbuilt: 3 }],
    ["stale", { failedAt: null, refreshedAt: ago(61), unbuilt: 3 }],
    ["failed", { failedAt: ago(1), refreshedAt: ago(10), unbuilt: 0 }],
  ] as const)("is %s for %o", (state, input) => {
    expect(analyticsStatusOf({ now: NOW, ...input }).state).toBe(state);
  });
});

describe("the failures of the two jobs", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const memory = createMemoryDb([
      [core_analytics_active_days, []],
      [core_analytics_coverage, []],
      [core_analytics_state, []],
    ]);
    let offline = false;
    const answer = async <T>(rows: T[]) =>
      await (offline
        ? Promise.reject(new Error("offline"))
        : Promise.resolve(rows));
    const execute = async () => await answer([{ count: 0 }]);
    const db = {
      ...memory.db,
      execute,
      select: (...fields: Parameters<typeof memory.db.select>) => {
        if (offline) throw new Error("offline");

        return memory.db.select(...fields);
      },
      // The purge moves `keptFrom` with SQL the memory database cannot run.
      insert: (table: Parameters<typeof memory.db.insert>[0]) => ({
        values: (values: Record<string, unknown>) =>
          "keptFrom" in values
            ? {
                onConflictDoUpdate: () => ({
                  returning: async () => await answer([values]),
                }),
              }
            : memory.db.insert(table).values(values),
      }),
      transaction: async (run: (tx: object) => Promise<unknown>) =>
        await run({ ...memory.db, execute }),
    } as unknown as ContentDatabase;
    const values: Record<string, unknown> = {
      core: { analytics: { collect: true, retentionDays: 760 } },
      db,
    };
    const c = {
      get: (key: string) => values[key],
    } as unknown as Context<EnvVitNode>;

    return {
      failing: async (job: (c: Context<EnvVitNode>) => Promise<unknown>) => {
        offline = true;
        await expect(job(c)).rejects.toThrow("offline");
        offline = false;
      },
      run: async (job: (c: Context<EnvVitNode>) => Promise<unknown>) => {
        await job(c);
      },
      state: async () => (await loadAnalyticsStatus(db, NOW)).state,
    };
  };

  it.each([
    ["reconcile", runAnalyticsReconcile, runAnalyticsRefresh],
    ["refresh", runAnalyticsRefresh, runAnalyticsReconcile],
  ] as const)(
    "keeps a failed %s until the same job succeeds",
    async (_label, job, other) => {
      const { failing, run, state } = setup();
      await run(runAnalyticsRefresh);
      expect(await state()).toBe("ok");

      await failing(job);
      expect(await state()).toBe("failed");
      await run(other);
      expect(await state()).toBe("failed");
      await run(job);
      expect(await state()).toBe("ok");
    },
  );
});
