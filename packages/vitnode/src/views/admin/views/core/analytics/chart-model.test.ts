import type {
  AnalyticsChart,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";

import { describe, expect, it } from "vitest";

import {
  analyticsChartRows,
  analyticsChartState,
  analyticsPoints,
  chartAxis,
  chartLabelIndexes,
  previousTotals,
} from "./chart-model";

const point = (value: null | number): AnalyticsValue => ({
  denominator: null,
  numerator: null,
  reason: value === null ? "collection_gap" : null,
  value,
});

const chartOf = (
  series: {
    points: (null | number)[];
    previous?: (null | number)[];
    source: string;
  }[],
  partial: boolean[] = [],
) =>
  ({
    buckets: (series[0]?.points ?? []).map((_, index) => ({
      end: `2026-02-0${index + 1}`,
      partial: partial[index] ?? false,
      start: `2026-02-0${index + 1}`,
    })),
    previousBuckets: null,
    series: series.map(({ points, previous, source }) => ({
      id: "publications",
      points: points.map(point),
      previous: previous?.map(point) ?? null,
      source,
    })),
  }) as unknown as AnalyticsChart;

describe("analyticsPoints", () => {
  it("leaves gaps open and marks what a line alone would hide", () => {
    const rows = analyticsChartRows(
      chartOf(
        [{ points: [4, 5, null, 6, null], source: "a" }],
        [true, false, false, false, false],
      ),
    );
    const points = analyticsPoints(rows, "publications:a");

    expect(points.map(({ value }) => value)).toEqual([4, 5, null, 6, null]);
    expect(points.map(({ isMarked }) => isMarked)).toEqual([
      true,
      false,
      false,
      true,
      false,
    ]);
  });
});

describe("previousTotals", () => {
  it("adds up the stack, but not when a part of it isn't known", () => {
    const rows = analyticsChartRows(
      chartOf([
        { points: [1, 1], previous: [2, 3], source: "a" },
        { points: [1, 1], previous: [5, null], source: "b" },
      ]),
    );

    expect(
      previousTotals(rows, ["publications:a", "publications:b"]).map(
        ({ value }) => value,
      ),
    ).toEqual([7, null]);
  });
});

describe("analyticsChartState", () => {
  it.each([
    ["unknown", [null, null]],
    ["empty", [0, null]],
    ["ready", [0, 3]],
  ])("is %s for %j", (state, points) => {
    expect(analyticsChartState(chartOf([{ points, source: "a" }]).series)).toBe(
      state,
    );
  });
});

describe("chartAxis", () => {
  it("runs from zero to a round number that fits the highest value", () => {
    expect(chartAxis(62)).toEqual({ max: 80, ticks: [0, 20, 40, 60, 80] });
    expect(chartAxis(100).max).toBe(100);
  });

  it("never counts in fractions, but ratios may", () => {
    expect(chartAxis(2)).toEqual({ max: 2, ticks: [0, 1, 2] });
    expect(chartAxis(0.3, false).ticks).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it("still has a height when everything is zero", () => {
    expect(chartAxis(0)).toEqual({ max: 1, ticks: [0, 1] });
  });
});

describe("chartLabelIndexes", () => {
  it("draws every label that fits, else every n-th back from the last", () => {
    const widths = Array.from({ length: 30 }, () => 40);

    expect(chartLabelIndexes(widths, 30 * 64)).toHaveLength(30);
    const indexes = chartLabelIndexes(widths, 640);
    expect(indexes).toEqual([2, 5, 8, 11, 14, 17, 20, 23, 26, 29]);
  });
});
