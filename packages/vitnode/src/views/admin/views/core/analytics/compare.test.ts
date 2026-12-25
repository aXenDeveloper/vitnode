import type { AnalyticsValue } from "@vitnode/api/lib/analytics/contract";

import { describe, expect, it } from "vitest";

import { compareAnalyticsValues } from "./compare";

const known = (value: number): AnalyticsValue => ({
  denominator: null,
  numerator: null,
  reason: null,
  value,
});
const missing: AnalyticsValue = {
  denominator: null,
  numerator: null,
  reason: "collection_gap",
  value: null,
};

const compare = (
  current: AnalyticsValue,
  previous: AnalyticsValue | null,
  unit: "count" | "ratio" | "seconds" = "count",
  polarity: "down" | "neutral" | "up" = "up",
) => compareAnalyticsValues({ current, polarity, previous, unit });

describe("compareAnalyticsValues", () => {
  it("gives the difference and its share of the period before", () => {
    expect(compare(known(150), known(100))).toEqual({
      difference: 50,
      kind: "change",
      ratio: 0.5,
      tone: "good",
    });
  });

  it("judges the direction by what is better for the metric", () => {
    expect(compare(known(5), known(10), "seconds", "down")).toMatchObject({
      tone: "good",
    });
    expect(compare(known(5), known(10), "count", "up")).toMatchObject({
      tone: "bad",
    });
    expect(compare(known(5), known(10), "count", "neutral")).toMatchObject({
      tone: "neutral",
    });
  });

  it("calls growth from zero new, not a percentage", () => {
    expect(compare(known(7), known(0))).toEqual({ kind: "new" });
    expect(compare(known(0), known(0))).toEqual({ kind: "none" });
  });

  it("moves ratios in points, from zero too", () => {
    const change = compare(known(0.25), known(0), "ratio");

    expect(change).toMatchObject({ difference: 0.25, ratio: null });
  });

  it("calls a ratio unchanged when the shown digits wouldn't differ", () => {
    expect(compare(known(0.5004), known(0.5), "ratio").kind).toBe("none");
  });

  it("subtracts the values as they are written, so the card adds up", () => {
    // 3 hr 29 min and 1 hr 55 min on the card.
    expect(compare(known(12_561), known(6876), "seconds")).toMatchObject({
      difference: 94 * 60,
    });
    // 39.5% and 39.1% on the card.
    expect(compare(known(15 / 38), known(9 / 23), "ratio")).toMatchObject({
      difference: 0.004,
    });
  });

  it("never compares against a value that isn't known", () => {
    expect(compare(known(7), missing)).toEqual({
      kind: "unknown",
      reason: "collection_gap",
    });
    expect(compare(missing, known(7)).kind).toBe("unknown");
    expect(compare(known(7), null)).toEqual({ kind: "off" });
  });
});
