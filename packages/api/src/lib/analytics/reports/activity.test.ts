import type { Context } from "hono";

import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import type { AnalyticsReportContext } from "./context";
import type { AnalyticsPlan } from "./plan";

import { readRollingActive, rollingAt } from "./activity";

const counts = { active1: 2, active30: 8, active7: 5 };

/** What the table holds: `computedAt` 0 is a placeholder nothing was built for. */
const contextWith = (
  rows: { computedAt: number; day: string }[],
): AnalyticsReportContext => {
  const dialect = new PgDialect();
  const db = {
    execute: async (query: SQL) =>
      await Promise.resolve(
        dialect.sqlToQuery(query).sql.startsWith("/* analytics:active-days */")
          ? rows.map(row => ({ ...counts, ...row }))
          : [],
      ),
    transaction: async <T>(run: (tx: unknown) => Promise<T>) => await run(db),
  };

  return {
    c: { get: () => db } as unknown as Context,
    coverage: [{ end: null, series: "member_activity", start: "2026-01-01" }],
    plan: {
      previous: null,
      range: { end: "2026-02-28", start: "2026-02-26" },
      today: "2026-03-02",
    } as unknown as AnalyticsPlan,
  } as unknown as AnalyticsReportContext;
};

it("keeps the last counts of a day that waits to be built again, and blanks one that never was", async () => {
  const context = contextWith([
    { computedAt: Date.parse("2026-02-28T03:00:00.000Z"), day: "2026-02-26" },
    { computedAt: 0, day: "2026-02-27" },
  ]);
  const days = await readRollingActive(context);
  const at = (metric: "dau" | "dau_mau" | "mau", day: string) =>
    rollingAt(context, metric, days)({ end: day, start: day });

  expect(at("dau", "2026-02-26")).toMatchObject({ reason: null, value: 2 });
  expect(at("mau", "2026-02-26")).toMatchObject({ reason: null, value: 8 });
  expect(at("dau_mau", "2026-02-26")).toMatchObject({ value: 0.25 });
  for (const day of ["2026-02-27", "2026-02-28"]) {
    expect(at("dau", day)).toMatchObject({ reason: "pending", value: null });
    expect(at("dau_mau", day)).toMatchObject({ reason: "pending" });
  }
});
