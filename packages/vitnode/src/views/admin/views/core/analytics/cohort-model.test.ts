import type { AnalyticsValue } from "@vitnode/api/lib/analytics/contract";

import { describe, expect, it } from "vitest";

import { cohortCells, moveInCohortGrid } from "./cohort-model";

const cell = (value: null | number): AnalyticsValue => ({
  denominator: 10,
  numerator: value === null ? null : value * 10,
  reason: value === null ? "immature" : null,
  value,
});

describe("cohortCells", () => {
  it("shades by the share that came back, and never a week that isn't known", () => {
    const cells = cohortCells({
      cells: [1, 0.75, 0.52, 0.35, 0.1, 0.05, 0, null].map(cell),
    } as never);

    expect(cells.map(({ level }) => level)).toEqual([
      6,
      6,
      5,
      4,
      2,
      1,
      0,
      null,
    ]);
    expect(cells.at(-1)).toMatchObject({
      value: { reason: "immature" },
      week: 7,
    });
  });
});

describe("moveInCohortGrid", () => {
  const size = { columns: 9, rows: 4 };

  it("moves one cell with an arrow and to the row's ends with Home and End", () => {
    const at = { column: 3, row: 1 };

    expect(moveInCohortGrid("ArrowRight", at, size)).toEqual({
      column: 4,
      row: 1,
    });
    expect(moveInCohortGrid("ArrowUp", at, size)).toEqual({
      column: 3,
      row: 0,
    });
    expect(moveInCohortGrid("Home", at, size)).toEqual({ column: 0, row: 1 });
    expect(moveInCohortGrid("End", at, size)).toEqual({ column: 8, row: 1 });
  });

  it("stops at the edges and leaves other keys to the browser", () => {
    const corner = { column: 8, row: 3 };

    expect(moveInCohortGrid("ArrowRight", corner, size)).toEqual(corner);
    expect(moveInCohortGrid("ArrowDown", corner, size)).toEqual(corner);
    expect(moveInCohortGrid("Tab", corner, size)).toBeNull();
  });
});
