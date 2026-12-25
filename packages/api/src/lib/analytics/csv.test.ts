import { describe, expect, it } from "vitest";

import type { AnalyticsReport, AnalyticsValue } from "./contract";

import {
  ANALYTICS_CSV_COLUMNS,
  analyticsBreakdownCsvRows,
  analyticsCsvCell,
  analyticsCsvFilename,
  analyticsCsvHeader,
  analyticsCsvLines,
  analyticsReportCsvRows,
} from "./csv";

/** A strict RFC 4180 reader: the file must mean the same to other programs. */
const parseCsv = (csv: string): string[][] => {
  const rows: string[][] = [[]];
  const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|$)/y;
  while (cell.lastIndex < csv.length) {
    const match = cell.exec(csv);
    if (!match) throw new Error("Not a CSV file.");
    const [, quoted, plain, separator] = match;
    rows.at(-1)?.push(quoted?.replaceAll('""', '"') ?? plain);
    if (separator !== ",") rows.push([]);
  }

  return rows.slice(0, -1);
};

const parse = (csv: string) => {
  const [header, ...lines] = parseCsv(csv.replace(/^\uFEFF/, ""));

  return lines.map(line =>
    Object.fromEntries(header.map((column, index) => [column, line[index]])),
  );
};

const value = (current: null | number): AnalyticsValue => ({
  denominator: null,
  numerator: null,
  reason: current === null ? "before_collection" : null,
  value: current,
});

const TITLE = 'Zażółć "gęślą", jaźń\nnowy wiersz';

const report = {
  breakdowns: [
    {
      columns: [
        { id: "views", polarity: "up", unit: "count" },
        { id: "reactions", polarity: "up", unit: "count" },
      ],
      id: "items",
      order: "desc",
      page: 1,
      pageSize: 10,
      rows: [
        {
          cells: { views: { current: value(3), previous: value(null) } },
          href: "/a",
          key: "@vitnode/blog:articles:1",
          label: TITLE,
          publishedAt: "2026-02-01T00:00:00.000Z",
          source: "@vitnode/blog:articles",
        },
      ],
      sort: "views",
      total: 40,
    },
  ],
  charts: [
    {
      buckets: [{ end: "2026-03-01", partial: true, start: "2026-03-01" }],
      id: "views",
      overlay: "aligned",
      previousBuckets: [
        { end: "2026-02-28", partial: true, start: "2026-02-28" },
      ],
      sampling: "sum",
      series: [
        {
          id: "views",
          points: [value(3)],
          polarity: "up",
          previous: [value(null)],
          source: null,
          unit: "count",
        },
      ],
    },
  ],
  cohorts: null,
  coverage: [
    {
      current: "full",
      id: "content_views",
      previous: "none",
      since: "2026-03-01",
    },
  ],
  cutoff: "2026-03-02T10:00:00.000Z",
  distributions: [],
  filters: {
    compare: true,
    grain: "day",
    grainMode: "auto",
    section: null,
    type: null,
  },
  kpis: [],
  notices: ["multiple_sections"],
  previousRange: { end: "2026-02-28", start: "2026-02-28" },
  range: {
    days: 1,
    end: "2026-03-01",
    preset: null,
    provisional: false,
    start: "2026-03-01",
  },
  report: "content",
  revision: "",
  status: { refreshedAt: null, state: "ok" },
  version: 1,
} satisfies AnalyticsReport;

describe("analyticsCsvCell", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ["+48", "'+48"],
    ["-1", "'-1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["  \u00A0=1+1", "'  \u00A0=1+1"],
    ["\u200B=1+1", "'\u200B=1+1"],
    ["\r\n=1+1", "'\r\n=1+1"],
    ["\tplain", "'\tplain"],
    ["\uFF1D1+1", "'\uFF1D1+1"],
    ["1 = 1", "1 = 1"],
    ["Łódź", "Łódź"],
  ])("writes the text %j as %j", (text, shown) => {
    expect(parseCsv(`${analyticsCsvCell(text)}\r\n`)).toEqual([[shown]]);
  });

  it.each([
    [-12.5, "-12.5"],
    [0, "0"],
    [Number.NaN, ""],
    [null, ""],
    [undefined, ""],
    [false, "false"],
  ])("writes %s as %j, unquoted", (cell, expected) => {
    expect(analyticsCsvCell(cell)).toBe(expected);
  });
});

describe("analytics CSV", () => {
  it("starts with a byte order mark and ends every line with CRLF", () => {
    const csv = analyticsCsvHeader() + analyticsCsvLines([{ value: 1 }]);

    expect(csv.startsWith("\uFEFFreport,section,")).toBe(true);
    expect(csv.split("\r\n")).toEqual([
      expect.any(String),
      expect.any(String),
      "",
    ]);
  });

  it("opens with the range, coverage and the line count it promises", () => {
    const rows = analyticsReportCsvRows(report, {
      later: 80,
      streamed: "items",
    });
    const info = rows.slice(
      0,
      rows.findIndex(row => row.section !== "info"),
    );

    expect(info).toContainEqual(
      expect.objectContaining({
        dimension: "range",
        dimension_key: "custom",
        period_end: "2026-03-01",
        period_start: "2026-03-01",
      }),
    );
    expect(info).toContainEqual(
      expect.objectContaining({
        dimension: "coverage",
        dimension_key: "content_views",
        previous_reason: "none",
        reason: "full",
      }),
    );
    expect(info.at(-1)).toMatchObject({
      dimension: "lines",
      value: rows.length + 80,
    });
  });

  it("leaves an unknown number empty and says why, beside its own dates", () => {
    const [point] = analyticsReportCsvRows(report, {
      later: 0,
      streamed: "items",
    }).filter(row => row.section === "chart");

    expect(parse(analyticsCsvHeader() + analyticsCsvLines([point]))).toEqual([
      expect.objectContaining({
        partial: "true",
        previous_period_start: "2026-02-28",
        previous_reason: "before_collection",
        previous_value: "",
        value: "3",
      }),
    ]);
  });

  it("writes one line per item and column, titles intact", () => {
    const rows = parse(
      analyticsCsvHeader() +
        analyticsCsvLines(
          analyticsBreakdownCsvRows(report, report.breakdowns[0]),
        ),
    );

    expect(rows).toEqual([
      expect.objectContaining({
        dimension_key: "'@vitnode/blog:articles:1",
        dimension_label: TITLE,
        metric_id: "views",
        value: "3",
      }),
      expect.objectContaining({
        metric_id: "reactions",
        reason: "not_applicable",
        value: "",
      }),
    ]);
    expect(Object.keys(rows[0])).toEqual([...ANALYTICS_CSV_COLUMNS]);
  });

  it("names the file after the report and its days", () => {
    expect(analyticsCsvFilename(report)).toBe(
      "vitnode-analytics-content-2026-03-01_2026-03-01.csv",
    );
  });
});
