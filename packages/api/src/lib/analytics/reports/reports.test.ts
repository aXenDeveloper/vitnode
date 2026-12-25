import { describe, expect, it } from "vitest";

import type { AnalyticsReport } from "../contract";
import type { AnalyticsCoverageInterval } from "../coverage";
import type { RollingActive } from "./activity";
import type { SignupDay } from "./retention";

import { zodAnalyticsQuery } from "../contract";
import { rollingValue, stickinessValue } from "./activity";
import { toContentCounts } from "./content-counts";
import { questionMetrics } from "./forum";
import { analyticsRevision } from "./index";
import { isUsableCutoff, planAnalyticsReport } from "./plan";
import { cohortRow, returnRate } from "./retention";
import {
  collectedSum,
  collectionReason,
  medianValue,
  recordedSum,
  sortBreakdownRows,
} from "./values";

const covered = (
  start: string,
  end: null | string = null,
): AnalyticsCoverageInterval[] => [
  { end, series: "member_activity", start },
  { end, series: "content_views", start },
];

const CUTOFF = new Date("2026-03-02T10:00:00.000Z");
const TODAY = "2026-03-02";

const planOf = (
  report: Parameters<typeof planAnalyticsReport>[0],
  query: Record<string, string>,
) => planAnalyticsReport(report, zodAnalyticsQuery.parse(query), CUTOFF);

describe("planAnalyticsReport", () => {
  it("compares finished days with as many before them", () => {
    expect(planOf("content", { range: "7d" })).toMatchObject({
      plan: {
        overlay: "aligned",
        previous: { end: "2026-02-22", start: "2026-02-16" },
        range: { end: "2026-03-01", start: "2026-02-23" },
        sort: "views",
      },
    });
  });

  it("does not compare a day that is not over", () => {
    expect(planOf("content", { range: "today" })).toMatchObject({
      plan: { compare: false, overlay: "off", previous: null },
    });
  });

  it.each([
    ["members", { section: "@vitnode/blog:categories.1" }, "invalid_filter"],
    ["moderation", { type: "@vitnode/blog:articles" }, "invalid_filter"],
    ["members", { sort: "views" }, "invalid_sort"],
    ["content", { sort: "topics" }, "invalid_sort"],
    ["content", { from: "2026-03-01", to: TODAY }, "not_finished"],
  ] as const)("refuses %s with %o as %s", (report, query, issue) => {
    expect(planOf(report, query)).toEqual({ issue });
  });

  it.each([
    ["now", CUTOFF, true],
    ["a day ago", new Date("2026-03-01T10:00:00.000Z"), true],
    ["over a day ago", new Date("2026-03-01T09:59:59.999Z"), false],
    ["in the future", new Date("2026-03-02T10:00:00.001Z"), false],
  ])("continues a report read %s: %s", (_label, cutoff, usable) => {
    expect(isUsableCutoff(cutoff, CUTOFF)).toBe(usable);
  });
});

describe("collected counts", () => {
  const week = { end: "2026-02-28", start: "2026-02-22" };
  const counts = new Map([["2026-02-25", 4]]);

  it.each([
    ["every day", covered("2026-01-01"), null],
    ["not the first day", covered("2026-02-23"), "before_collection"],
    ["no day", [], "before_collection"],
    ["not the last day", covered("2026-01-01", "2026-02-27"), "collection_gap"],
  ] as const)("covering %s", (_label, intervals, reason) => {
    expect(collectionReason(intervals, "content_views", week)).toBe(reason);
    expect(
      collectedSum(counts, intervals, "content_views")(week),
    ).toMatchObject(
      reason ? { reason, value: null } : { reason: null, value: 4 },
    );
  });

  it("says zero about days that were counted", () => {
    expect(recordedSum(new Map())(week)).toMatchObject({
      reason: null,
      value: 0,
    });
  });
});

describe("rolling member counts", () => {
  const day = "2026-02-28";
  const row: RollingActive = {
    active1: 2,
    active30: 8,
    active7: 5,
    pending: false,
  };

  it.each([
    ["dau", covered(day), row, 2, null],
    ["wau", covered("2026-02-22"), row, 5, null],
    ["wau", covered("2026-02-23"), row, null, "before_collection"],
    ["mau", covered("2026-01-30"), row, 8, null],
    ["mau", covered("2026-01-31"), row, null, "before_collection"],
    ["dau", covered(day), { ...row, pending: true }, null, "pending"],
    ["dau", covered(day), undefined, null, "pending"],
  ] as const)("shows %s", (metric, intervals, active, value, reason) => {
    expect(
      rollingValue(
        metric,
        day,
        new Map(active ? [[day, active]] : []),
        intervals,
      ),
    ).toMatchObject({ reason, value });
  });

  it("divides a day by its month, and not by an empty one", () => {
    const of = (active: RollingActive) =>
      stickinessValue(day, new Map([[day, active]]), covered("2026-01-01"));

    expect(of(row)).toMatchObject({
      denominator: 8,
      numerator: 2,
      value: 0.25,
    });
    expect(of({ ...row, active1: 0, active30: 0 })).toMatchObject({
      reason: "no_eligible",
      value: null,
    });
  });
});

describe("retention", () => {
  const signup = (
    size: number,
    returned7: number,
    weeks: number[] = [],
  ): SignupDay => ({
    returned: { 1: 0, 30: 0, 7: returned7 },
    size,
    weeks: Array.from({ length: 9 }, (_, week) => weeks[week] ?? 0),
  });
  const known = { coverage: covered("2026-01-01"), today: TODAY };
  const period = { end: "2026-02-28", start: "2026-02-20" };

  it("is 2 of 3 when two of three members came back exactly 7 days later", () => {
    const signups = new Map([
      ["2026-02-20", signup(1, 1)],
      ["2026-02-21", signup(1, 1)],
      ["2026-02-22", signup(1, 0)],
    ]);

    expect(returnRate(signups, period, 7, known)).toEqual({
      denominator: 3,
      numerator: 2,
      reason: null,
      value: 2 / 3,
    });
  });

  it("leaves out signups whose seventh day is not over", () => {
    const signups = new Map([
      ["2026-02-22", signup(2, 1)],
      ["2026-02-23", signup(5, 5)],
    ]);

    expect(returnRate(signups, period, 7, known)).toMatchObject({
      denominator: 2,
      numerator: 1,
    });
  });

  it.each<[string, string[], AnalyticsCoverageInterval[], string]>([
    ["nobody joined", [], known.coverage, "no_eligible"],
    ["the day is still to come", ["2026-02-23"], known.coverage, "immature"],
    ["nobody counted then", ["2026-02-20"], [], "before_collection"],
    [
      "counting stopped",
      ["2026-02-20"],
      covered("2026-01-01", "2026-02-25"),
      "collection_gap",
    ],
  ] as const)("is unknown when %s", (_label, days, coverage, reason) => {
    expect(
      returnRate(
        new Map(days.map(day => [day, signup(1, 0)] as const)),
        period,
        7,
        {
          coverage,
          today: TODAY,
        },
      ),
    ).toMatchObject({ reason, value: null });
  });

  it("shows a cohort's week once its last member completed it", () => {
    // Last signup on 02-15: W1 ended 02-28, W2 runs to 03-07.
    const signups = new Map([
      ["2026-02-09", signup(1, 0, [1, 1])],
      ["2026-02-15", signup(3, 0, [3, 1])],
    ]);
    const { cells, size } = cohortRow(
      signups,
      { end: "2026-02-15", start: "2026-02-09" },
      known,
    );

    expect(size).toBe(4);
    expect(cells.map(({ reason, value }) => value ?? reason)).toEqual([
      1,
      0.5,
      ...Array.from({ length: 7 }, () => "immature"),
    ]);
  });

  it("does not show a week with a day nobody counted", () => {
    const { cells } = cohortRow(
      new Map([["2026-02-09", signup(1, 0, [1, 1])]]),
      { end: "2026-02-15", start: "2026-02-09" },
      { coverage: covered("2026-01-01", "2026-02-20"), today: TODAY },
    );

    expect(
      cells.slice(0, 2).map(({ reason, value }) => value ?? reason),
    ).toEqual([1, "collection_gap"]);
  });
});

describe("forum quality", () => {
  const stats = {
    answerable: 0,
    answered: 0,
    bins: [],
    median: null,
    old: 0,
    solved: 0,
    topics: 0,
    unanswered: 0,
  };

  it.each([
    ["no topics", stats, 0, null],
    ["only fresh topics", { ...stats, topics: 2 }, null, "immature"],
    ["old ones", { ...stats, old: 3, topics: 4, unanswered: 2 }, 2, null],
  ] as const)("counts unanswered topics of %s", (_label, of, value, reason) => {
    expect(questionMetrics(of).unanswered_24h).toMatchObject({ reason, value });
  });

  it("has no solved rate where answers cannot be accepted", () => {
    expect(questionMetrics({ ...stats, topics: 5 }).solved_rate).toMatchObject({
      reason: "no_eligible",
      value: null,
    });
  });

  it("has no median of nothing", () => {
    expect(medianValue(null, 0)).toMatchObject({
      reason: "no_eligible",
      value: null,
    });
  });
});

describe("content counts", () => {
  it("counts an item in each of its sections and once in its type", () => {
    const registered = {
      definition: { sectionsKey: "categories" },
      pluginId: "@vitnode/blog",
    } as Parameters<typeof toContentCounts>[0][number]["registered"];
    const counts = toContentCounts(
      [{ key: "articles", registered }],
      [
        {
          current: true,
          day: "2026-03-01",
          sections: null,
          source: 0,
          total: 1,
        },
        {
          current: true,
          day: null,
          sections: '["1","2"]',
          source: 0,
          total: 1,
        },
      ],
    );

    expect(counts.multipleSections).toBe(true);
    expect([...(counts.sources.get("articles") ?? [])]).toEqual([
      ["2026-03-01", 1],
    ]);
    expect([...(counts.sections.get("articles")?.values() ?? [])]).toEqual([
      { current: 1, previous: 0 },
      { current: 1, previous: 0 },
    ]);
  });

  it.each(["asc", "desc"] as const)("sorts unknown last (%s)", order => {
    const row = (key: string, value: null | number) => ({
      cells: {
        topics: {
          current: {
            denominator: null,
            numerator: null,
            reason: null,
            value,
          },
          previous: null,
        },
      },
      href: null,
      key,
      label: null,
      publishedAt: null,
      source: null,
    });

    expect(
      sortBreakdownRows(
        [row("unknown", null), row("one", 1), row("two", 2)],
        "topics",
        order,
      ).map(({ key }) => key),
    ).toEqual(
      order === "asc" ? ["one", "two", "unknown"] : ["two", "one", "unknown"],
    );
  });
});

describe("analyticsRevision", () => {
  const cell = (value: number) => ({
    current: { denominator: null, numerator: null, reason: null, value },
    previous: null,
  });
  const table = (
    id: "items" | "types",
    rows: { key: string; label?: string; views: number }[],
    total = 40,
  ): AnalyticsReport["breakdowns"][number] => ({
    columns: [],
    id,
    order: "desc",
    page: 1,
    pageSize: 10,
    rows: rows.map(({ key, label = null, views }) => ({
      cells: { views: cell(views) },
      href: null,
      key,
      label,
      publishedAt: null,
      source: null,
    })),
    sort: "views",
    total,
  });
  const read = (
    breakdowns: AnalyticsReport["breakdowns"],
    {
      provisional = false,
      scope = ["a", "b"],
      type = null,
    }: { provisional?: boolean; scope?: string[]; type?: string | null } = {},
  ) =>
    analyticsRevision(
      {
        breakdowns,
        charts: [],
        cohorts: null,
        coverage: [],
        distributions: [],
        filters: {
          compare: true,
          grain: "day",
          grainMode: "auto",
          section: null,
          type,
        },
        kpis: [],
        notices: [],
        previousRange: null,
        range: {
          days: 1,
          end: "2026-03-01",
          preset: null,
          provisional,
          start: "2026-03-01",
        },
        report: "content",
      },
      scope,
    );
  const revision = (...breakdowns: AnalyticsReport["breakdowns"]) =>
    read(breakdowns);
  const types = table("types", [{ key: "a", views: 1 }]);
  const items = table("items", [{ key: "x", views: 1 }]);
  const base = revision(types, items);

  it.each([
    ["another page of the ranking", types, table("items", [])],
    [
      "names in another language",
      table("types", [{ key: "a", label: "Wątki", views: 1 }]),
      items,
    ],
  ])("stays the same for %s", (_label, ...breakdowns) => {
    expect(revision(...breakdowns)).toBe(base);
  });

  it.each([
    ["a number", table("types", [{ key: "a", views: 2 }]), items],
    ["how many items rank", types, table("items", [], 41)],
  ])("changes with %s", (_label, ...breakdowns) => {
    expect(revision(...breakdowns)).not.toBe(base);
  });

  it("knows an unfinished day by access and filters, not by its numbers", () => {
    const today = read([types, items], { provisional: true });
    const later = [table("types", [{ key: "a", views: 9 }])];

    expect(read(later, { provisional: true })).toBe(today);
    expect(read(later, { provisional: true, scope: ["b", "a"] })).toBe(today);
    expect(read(later, { provisional: true, scope: ["a"] })).not.toBe(today);
    expect(read(later, { provisional: true, type: "a" })).not.toBe(today);
  });
});
