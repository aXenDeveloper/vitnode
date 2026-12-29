import type { QueryClient } from "@tanstack/react-query";
import type { AnalyticsReportId } from "@vitnode/api/lib/analytics/contract";

import { describe, expect, it } from "vitest";

import type { AnalyticsSearch } from "./route-search";

import { loadAnalyticsLanding, loadAnalyticsReport } from "./route";

const contextWith = ({
  reports,
  search,
}: {
  reports: AnalyticsReportId[];
  search: AnalyticsSearch;
}) => ({
  adminAccess: {
    session: { permissions: { permissions: [], root: true }, user: { id: 1 } },
    status: "granted",
  } as never,
  locale: "en",
  queryClient: {
    getQueriesData: () => [],
    query: async () =>
      await Promise.resolve({ reports, sources: [], pluginReports: [] }),
  } as unknown as QueryClient,
  search,
  t: ((key: string) => key) as never,
});

const redirectOf = async (loading: Promise<unknown>) =>
  await loading.then(
    () => {
      throw new Error("Expected a redirect");
    },
    (thrown: unknown) => (thrown as { options: unknown }).options,
  );

describe("loadAnalyticsLanding", () => {
  it("replaces itself with the first report the admin may read", async () => {
    expect(
      await redirectOf(
        loadAnalyticsLanding(
          contextWith({ reports: ["members", "content"], search: {} }),
        ),
      ),
    ).toMatchObject({ replace: true, to: "/admin/core/analytics/members" });
  });

  it("keeps the period and drops params that report doesn't take", async () => {
    expect(
      await redirectOf(
        loadAnalyticsLanding(
          contextWith({
            reports: ["retention"],
            search: { grain: "week", range: "90d" },
          }),
        ),
      ),
    ).toMatchObject({ search: { range: "90d" } });
  });
});

describe("loadAnalyticsReport", () => {
  it("replaces a URL whose filter no longer exists", async () => {
    expect(
      await redirectOf(
        loadAnalyticsReport({
          ...contextWith({
            reports: ["content"],
            search: { range: "90d", type: "@acme/gone:photos" },
          }),
          report: "content",
        }),
      ),
    ).toMatchObject({
      replace: true,
      search: { range: "90d" },
      to: "/admin/core/analytics/content",
    });
  });

  it.each([
    [{ grain: "year", range: "banana" }, {}],
    [{ page: 1, sort: "nope" }, {}],
    [{ range: "90d", type: "<script>" }, { range: "90d" }],
  ])("replaces a URL with params it can't read: %j", async (raw, search) => {
    const options = await redirectOf(
      loadAnalyticsReport({
        ...contextWith({
          reports: ["content"],
          search: raw as AnalyticsSearch,
        }),
        report: "content",
      }),
    );

    expect(options).toMatchObject({ replace: true });
    expect(options).toHaveProperty("search", search);
  });

  it("opens a report without a redirect, unknown params aside", async () => {
    const data = await loadAnalyticsReport({
      ...contextWith({
        reports: ["content"],
        search: { range: "90d", utm_source: "mail" } as AnalyticsSearch,
      }),
      report: "content",
    });

    expect(data).toMatchObject({ report: "content", search: { range: "90d" } });
  });
});
