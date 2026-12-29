import { describe, expect, it } from "vitest";

import type { GridMetrics, WidgetSize } from "./resize";

import { resizeTarget, stepSize } from "./resize";

const board: GridMetrics = {
  columns: 12,
  gap: 16,
  rowHeights: { 1: 224, 2: 320, 3: 448 },
  track: 64,
};

const drag = (
  dx: number,
  dy: number,
  {
    columns = 4,
    maxColumns,
    metrics = board,
    minSpan = 1,
    rows = 1,
  }: {
    columns?: WidgetSize["columns"];
    maxColumns?: number;
    metrics?: GridMetrics;
    minSpan?: 1 | 2 | 3;
    rows?: WidgetSize["rows"];
  } = {},
) =>
  resizeTarget({
    dx,
    dy,
    maxColumns,
    metrics,
    minSpan,
    start: { columns, rows },
  });

describe("resizing a dashboard widget by its corner", () => {
  it("keeps the size while the corner has not travelled", () => {
    expect(drag(0, 0, { columns: 8, rows: 2 })).toStrictEqual({
      columns: 8,
      rows: 2,
    });
  });

  it("snaps to the next width once the corner passes half of it", () => {
    expect(drag(70, 0)).toStrictEqual({ columns: 4, rows: 1 });
    expect(drag(90, 0)).toStrictEqual({ columns: 6, rows: 1 });
    expect(drag(640, 0)).toStrictEqual({ columns: 12, rows: 1 });
  });

  it("snaps the height to the nearest row size", () => {
    expect(drag(0, 60)).toStrictEqual({ columns: 4, rows: 2 });
    expect(drag(0, 400)).toStrictEqual({ columns: 4, rows: 3 });
    expect(drag(0, -300, { rows: 3 })).toStrictEqual({ columns: 4, rows: 1 });
  });

  it("never goes narrower than the widget allows", () => {
    expect(drag(-600, 0, { columns: 12, minSpan: 2 })).toStrictEqual({
      columns: 8,
      rows: 1,
    });
  });

  it("leaves the neighbor in the row its smallest width", () => {
    expect(drag(640, 0, { maxColumns: 9 })).toStrictEqual({
      columns: 9,
      rows: 1,
    });
  });

  it("only changes the height on a single-column screen", () => {
    const oneColumn = { ...board, columns: 1 };

    expect(drag(900, 200, { columns: 8, metrics: oneColumn })).toStrictEqual({
      columns: 8,
      rows: 3,
    });
  });
});

describe("resizing a dashboard widget from the keyboard", () => {
  const size = { columns: 6, rows: 2 } as const;

  it("widens and narrows with the arrows pointing along the reading direction", () => {
    expect(
      stepSize({ key: "ArrowRight", minSpan: 1, rtl: false, size }),
    ).toStrictEqual({ columns: 8, rows: 2 });
    expect(
      stepSize({ key: "ArrowLeft", minSpan: 1, rtl: false, size }),
    ).toStrictEqual({ columns: 4, rows: 2 });
    expect(
      stepSize({ key: "ArrowLeft", minSpan: 1, rtl: true, size }),
    ).toStrictEqual({ columns: 8, rows: 2 });
  });

  it("grows and shrinks the height with down and up", () => {
    expect(
      stepSize({ key: "ArrowDown", minSpan: 1, rtl: false, size }),
    ).toStrictEqual({ columns: 6, rows: 3 });
    expect(
      stepSize({ key: "ArrowUp", minSpan: 1, rtl: false, size }),
    ).toStrictEqual({ columns: 6, rows: 1 });
  });

  it("stops at the edges instead of wrapping", () => {
    expect(
      stepSize({
        key: "ArrowLeft",
        minSpan: 2,
        rtl: false,
        size: { columns: 8, rows: 2 },
      }),
    ).toStrictEqual({ columns: 8, rows: 2 });
    expect(
      stepSize({
        key: "ArrowDown",
        minSpan: 1,
        rtl: false,
        size: { columns: 4, rows: 3 },
      }),
    ).toStrictEqual({ columns: 4, rows: 3 });
  });

  it("leaves every other key alone", () => {
    expect(stepSize({ key: "Enter", minSpan: 1, rtl: false, size })).toBeNull();
  });
});
