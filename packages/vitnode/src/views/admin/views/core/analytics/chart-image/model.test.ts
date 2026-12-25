import { describe, expect, it } from "vitest";

import type { ChartImageSeries } from "./model";

import { chartImageMax, chartImagePlotHeight } from "./model";

const series = (
  kind: ChartImageSeries["kind"],
  values: ChartImageSeries["values"],
): ChartImageSeries => ({ color: "red", kind, style: "solid", values });

describe("chartImageMax", () => {
  it("stacks bars and lets each line stand on its own", () => {
    expect(
      chartImageMax([series("bar", [2, 5]), series("bar", [3, null])]),
    ).toBe(5);
    expect(
      chartImageMax([
        series("bar", [2, 4]),
        series("bar", [3, 4]),
        series("line", [6, 7]),
      ]),
    ).toBe(8);
    expect(chartImageMax([series("line", [2]), series("line", [3])])).toBe(3);
  });

  it("is zero without values", () => {
    expect(chartImageMax([])).toBe(0);
    expect(chartImageMax([series("line", [null])])).toBe(0);
  });
});

describe("chartImagePlotHeight", () => {
  it("grows with the rows so none are squeezed or cut", () => {
    const heatmap = (rows: number) =>
      chartImagePlotHeight({
        columns: [],
        kind: "heatmap",
        rows: Array.from({ length: rows }, () => ({
          cells: [],
          label: "",
          size: "",
        })),
      });

    expect(heatmap(53) - heatmap(52)).toBe(heatmap(2) - heatmap(1));
  });
});
