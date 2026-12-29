import type { AnalyticsCapabilities } from "@vitnode/api/lib/analytics/contract";

import {
  ANALYTICS_PAGED_BREAKDOWN,
  ANALYTICS_REPORT_FILTERS,
  ANALYTICS_REPORTS,
} from "@vitnode/api/lib/analytics/contract";
import { describe, expect, it } from "vitest";

import {
  ANALYTICS_ROUTE_PARAMS,
  dropStaleAnalyticsFilters,
  normalizeAnalyticsSearch,
  sharedAnalyticsSearch,
} from "./route-search";

describe("ANALYTICS_ROUTE_PARAMS", () => {
  it.each(ANALYTICS_REPORTS)("takes what the API's %s report takes", report => {
    const { sorts, ...filters } = ANALYTICS_ROUTE_PARAMS[report];

    expect(filters).toEqual(ANALYTICS_REPORT_FILTERS[report]);
    // The Overview shows the start of its table and links to Content for more.
    expect(sorts).toEqual(
      report === "overview"
        ? []
        : (ANALYTICS_PAGED_BREAKDOWN[report]?.sorts ?? []),
    );
  });
});

describe("normalizeAnalyticsSearch", () => {
  const content = normalizeAnalyticsSearch("content");

  it("writes nothing for the defaults", () => {
    expect(
      content({ order: "desc", page: 1, range: "30d", sort: "views" }),
    ).toEqual({});
    expect(normalizeAnalyticsSearch("overview")({ metric: "active" })).toEqual(
      {},
    );
  });

  it("keeps every valid param, and is stable when run again", () => {
    const search = content({
      compare: "none",
      grain: "week",
      order: "asc",
      page: "3",
      range: "90d",
      section: "@acme/forum:12",
      sort: "reactions",
      type: "@acme/forum:topics",
    });

    expect(search).toEqual({
      compare: "none",
      grain: "week",
      order: "asc",
      page: 3,
      range: "90d",
      section: "@acme/forum:12",
      sort: "reactions",
      type: "@acme/forum:topics",
    });
    expect(content(search)).toEqual(search);
  });

  it("drops what isn't valid", () => {
    expect(
      content({
        compare: "yes",
        grain: "year",
        metric: "views",
        page: "-2",
        range: "31d",
        sort: "topics",
        type: "<script>",
      }),
    ).toEqual({});
  });

  it("drops what the report doesn't take", () => {
    expect(
      normalizeAnalyticsSearch("retention")({
        grain: "week",
        page: 2,
        range: "90d",
        section: "@acme/forum:12",
        type: "@acme/forum:topics",
      }),
    ).toEqual({ range: "90d" });
  });

  it("prefers custom dates to a preset, in calendar order", () => {
    expect(
      content({ from: "2026-02-10", range: "90d", to: "2026-02-01" }),
    ).toEqual({ from: "2026-02-01", to: "2026-02-10" });
  });

  it.each([
    ["longer than a year", "2025-01-01", "2026-01-01"],
    ["not a real day", "2026-02-30", "2026-03-02"],
    ["half a range", "2026-02-01", undefined],
  ])("drops dates that are %s", (_, from, to) => {
    expect(content({ from, to })).toEqual({});
  });

  it("allows exactly 365 days", () => {
    expect(content({ from: "2025-01-01", to: "2025-12-31" })).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
  });
});

describe("sharedAnalyticsSearch", () => {
  it("keeps the period, comparison and grain, not the report's own filters", () => {
    expect(
      sharedAnalyticsSearch({
        compare: "none",
        grain: "month",
        metric: "views",
        page: 2,
        range: "90d",
        section: "@acme/forum:12",
        sort: "reactions",
        type: "@acme/forum:topics",
      }),
    ).toEqual({ compare: "none", grain: "month", range: "90d" });
  });
});

describe("dropStaleAnalyticsFilters", () => {
  const sources = [
    {
      key: "@acme/forum:topics",
      sections: [{ key: "@acme/forum:12" }],
    },
    { key: "@acme/blog:articles", sections: [{ key: "@acme/blog:3" }] },
  ] as unknown as AnalyticsCapabilities["sources"];

  it("returns the same search when nothing is stale", () => {
    const search = {
      section: "@acme/forum:12",
      type: "@acme/forum:topics",
    };

    expect(dropStaleAnalyticsFilters(search, { sources })).toBe(search);
  });

  it("drops a deleted section and the page that belonged to it", () => {
    expect(
      dropStaleAnalyticsFilters(
        { page: 4, range: "90d", section: "@acme/forum:99" },
        { sources },
      ),
    ).toEqual({ range: "90d" });
  });

  it("drops a type whose plugin is gone, but not a section that still exists", () => {
    expect(
      dropStaleAnalyticsFilters(
        { section: "@acme/blog:3", type: "@acme/gallery:photos" },
        { sources },
      ),
    ).toEqual({ section: "@acme/blog:3" });
  });

  it("drops a section of another type", () => {
    expect(
      dropStaleAnalyticsFilters(
        { section: "@acme/blog:3", type: "@acme/forum:topics" },
        { sources },
      ),
    ).toEqual({ type: "@acme/forum:topics" });
  });
});
