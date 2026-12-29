import { describe, expect, it } from "vitest";

import {
  alignedPrecedingBuckets,
  analyticsBuckets,
  analyticsInstants,
  autoAnalyticsGrain,
  precedingAnalyticsRange,
  resolveAnalyticsRange,
} from "./range";

const today = "2026-03-02";

describe("resolveAnalyticsRange", () => {
  it.each([
    [{ range: "7d" }, "2026-02-23", "2026-03-01", 7],
    [{}, "2026-01-31", "2026-03-01", 30],
    [{ range: "nonsense" }, "2026-01-31", "2026-03-01", 30],
    [{ range: "today" }, today, today, 1],
    [{ from: "2024-02-28", to: "2024-03-01" }, "2024-02-28", "2024-03-01", 3],
    [{ from: "2026-02-10", to: "2026-02-01" }, "2026-02-01", "2026-02-10", 10],
  ])("reads %o", (query, start, end, days) => {
    expect(resolveAnalyticsRange({ ...query, today })).toMatchObject({
      range: { days, end, start },
    });
  });

  it.each([
    [{ from: "2026-02-01" }, "invalid_day"],
    [{ from: "2026-02-30", to: "2026-03-01" }, "invalid_day"],
    [{ from: "2026-02-01", to: today }, "not_finished"],
    [{ from: "2025-02-28", to: "2026-02-28" }, "too_wide"],
  ])("refuses %o as %s", (query, issue) => {
    expect(resolveAnalyticsRange({ ...query, today })).toEqual({ issue });
  });
});

describe("periods and buckets", () => {
  it("compares with as many days just before, over a leap day", () => {
    expect(
      precedingAnalyticsRange({ end: "2024-03-07", start: "2024-03-01" }),
    ).toEqual({ end: "2024-02-29", start: "2024-02-23" });
  });

  it("reads whole UTC days, the end exclusive", () => {
    const { from, to } = analyticsInstants({ end: today, start: today });

    expect([from.toISOString(), to.toISOString()]).toEqual([
      "2026-03-02T00:00:00.000Z",
      "2026-03-03T00:00:00.000Z",
    ]);
  });

  it("clips calendar weeks to the range and says which are cut", () => {
    expect(
      analyticsBuckets({ end: "2026-03-10", start: "2026-02-25" }, "week"),
    ).toEqual([
      { end: "2026-03-01", partial: true, start: "2026-02-25" },
      { end: "2026-03-08", partial: false, start: "2026-03-02" },
      { end: "2026-03-10", partial: true, start: "2026-03-09" },
    ]);
  });

  it.each([
    [45, "day"],
    [46, "week"],
    [182, "week"],
    [183, "month"],
  ])("groups %i days by %s", (days, grain) => {
    expect(autoAnalyticsGrain(days)).toBe(grain);
  });

  it.each([
    ["day", "2026-02-25", 5],
    ["week", "2026-02-25", null],
    ["week", "2026-02-16", 2],
    ["month", "2026-02-16", null],
  ] as const)("lines up %s buckets from %s: %s", (grain, start, buckets) => {
    expect(
      alignedPrecedingBuckets({ end: "2026-03-01", start }, grain)?.length ??
        null,
    ).toBe(buckets);
  });
});
