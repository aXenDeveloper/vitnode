import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalyticsReport } from "@/lib/analytics/contract";
import type { AnalyticsSourceDefinition } from "@/lib/analytics/sources";
import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import {
  defineAnalyticsReport,
  defineAnalyticsMetric,
  knownValue,
} from "@/analytics";
import {
  core_analytics_active_days,
  core_analytics_coverage,
  core_analytics_state,
} from "@/database/analytics";
import { core_audit_logs } from "@/database/audit";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  registerAnalyticsReports,
  type AnalyticsReportDefinition,
} from "@/lib/analytics/plugin-report";
import { createTestCache } from "@/tests/cache";
import {
  testCategoryContentType,
  testLocalizedCategoryContentType,
} from "@/tests/content-fixtures";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { analyticsBreakdownAdminRoute } from "./routes/breakdown.route";
import { analyticsCapabilitiesAdminRoute } from "./routes/capabilities.route";
import { analyticsExportAdminRoute } from "./routes/export.route";
import { analyticsReportAdminRoute } from "./routes/report.route";

const PLUGIN = "@vitnode/example";
const MEMBER_ROLE = 3;
const NOW = new Date("2026-03-02T10:00:00.000Z");

const analytics = (permission: string): PermissionsStaffArgs => ({
  module: "analytics",
  permission,
  plugin: "@vitnode/core",
});
const canView = ({
  permissionModule,
}: {
  permissionModule: string;
}): PermissionsStaffArgs => ({
  module: permissionModule,
  permission: "can_view",
  plugin: PLUGIN,
});

const viewer = [
  analytics("can_view"),
  canView(testCategoryContentType),
  canView(testLocalizedCategoryContentType),
];

const STAFF = {
  analyst: viewer,
  exportOnly: [analytics("can_export")],
  contentless: [analytics("can_view"), analytics("can_export")],
  exporter: [...viewer, analytics("can_export")],
  moderation: [...viewer, analytics("can_view_moderation")],
  moderationExporter: [
    ...viewer,
    analytics("can_export"),
    analytics("can_view_moderation"),
  ],
  partial: [
    analytics("can_view"),
    analytics("can_export"),
    canView(testCategoryContentType),
  ],
  publicModerator: [],
  root: [],
  translator: [canView(testCategoryContentType)],
} satisfies Record<string, PermissionsStaffArgs[]>;

type Staff = "guest" | keyof typeof STAFF;

const IDS = Object.fromEntries(
  Object.keys(STAFF).map((name, index) => [name, index + 1]),
) as Record<Staff, number>;

const source = (
  id: string,
  contentTypeId: string,
  definition: Partial<AnalyticsSourceDefinition> = {},
): AnalyticsSourceDefinition => ({
  contentTypeId,
  describe: async (_c, { ids }) =>
    await Promise.resolve(
      new Map(ids.map(item => [item, { href: null, title: `=item ${item}` }])),
    ),
  id,
  kind: "root",
  read: async (_c, { all }) =>
    await Promise.resolve({
      items: sql`(select 1)`,
      restricted: !all,
      sections: [
        { href: null, id: "1", label: "Open" },
        ...(all ? [{ href: null, id: "2", label: "Private" }] : []),
      ],
    }),
  ...definition,
});

/** What the reports' named statements answer; the rest answer nothing. */
const ROWS: Record<string, Record<string, unknown>[]> = {
  registrations: [{ day: "2026-03-01", members: 3 }],
};

const dialect = new PgDialect();

const harness = async ({
  describe,
  read,
  rows = {},
  reports = [],
}: {
  reports?: AnalyticsReportDefinition[];
  describe?: AnalyticsSourceDefinition["describe"];
  read?: AnalyticsSourceDefinition["read"];
  rows?: typeof ROWS;
} = {}) => {
  const cache = createTestCache();
  for (const [name, permissions] of Object.entries(STAFF)) {
    await grantStaffPermissions(cache, {
      permissions:
        name === "root" ? { permissions: [], root: true } : permissions,
      userId: IDS[name as Staff],
    });
  }
  await grantStaffPermissions(cache, {
    permissions: { permissions: [], root: true },
    type: "moderator",
    userId: IDS.publicModerator,
  });
  const memory = createMemoryDb([
    [
      core_users,
      Object.entries(IDS).map(([name, id]) => ({
        id,
        name,
        nameCode: name,
        roleId: MEMBER_ROLE,
      })),
    ],
    [core_roles, [{ color: null, id: MEMBER_ROLE, prefix: null }]],
    [core_users_secondary_roles, []],
    [core_analytics_active_days, []],
    [core_analytics_coverage, []],
    [core_analytics_state, []],
    [core_audit_logs, []],
  ]);

  const answers = { ...ROWS, ...rows };
  const statements: string[] = [];
  const connections = { open: 0 };
  const db: Record<string, unknown> = {
    ...memory.db,
    execute: async (query: SQL) => {
      const text = dialect.sqlToQuery(query).sql;
      statements.push(text);
      const [, name = ""] = /^\/\* analytics:([\w-]+)/.exec(text) ?? [];

      return await Promise.resolve(answers[name] ?? []);
    },
    transaction: async <T>(run: (tx: unknown) => Promise<T>) => {
      connections.open += 1;
      try {
        return await run(db);
      } finally {
        connections.open -= 1;
      }
    },
  };

  const sources = [
    source("open", testCategoryContentType.id, {
      ...(describe && { describe }),
      ...(read && { read }),
    }),
    source("guarded", testLocalizedCategoryContentType.id),
  ].map(definition => ({ definition, pluginId: PLUGIN }));
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    const name = c.req.header("x-admin") as Staff;
    c.set(
      "admin",
      (name === "guest"
        ? undefined
        : {
            user: { id: IDS[name], name, roleId: MEMBER_ROLE },
          }) as unknown as Context["var"]["admin"],
    );
    c.set("cache", cache);
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("core", {
      analytics: {
        sources,
        reports: registerAnalyticsReports(
          reports.map(definition => ({ definition, pluginId: PLUGIN })),
          sources,
        ),
      },
      contentModels: [],
      contentTypes: [
        testCategoryContentType,
        testLocalizedCategoryContentType,
      ].map(definition => ({
        definition: {
          ...definition,
          views: { ...definition.views, enabled: true },
        },
        pluginId: PLUGIN,
      })),
      plugins: [{ id: PLUGIN }],
    } as unknown as Context["var"]["core"]);
    await next();
  });
  for (const built of [
    analyticsCapabilitiesAdminRoute,
    analyticsReportAdminRoute,
    analyticsBreakdownAdminRoute,
    analyticsExportAdminRoute,
  ]) {
    app.openapi(built.route, built.handler);
  }

  return {
    answers,
    audits: () => memory.rows(core_audit_logs),
    get: async (admin: Staff, path: string) =>
      await app.request(path, { headers: { "x-admin": admin } }),
    /** Transactions open right now, each of which holds a connection. */
    openTransactions: () => connections.open,
    statements,
  };
};

/** What the ranking statement answers: `counts` items per chunk. */
const itemRanking = (...counts: number[]) => ({
  "item-ranking": counts.map((size, chunk) => ({
    items: JSON.stringify(
      Array.from({ length: size }, (_, index) => [
        0,
        `${chunk}-${index}`,
        "2026-02-01T00:00:00.000Z",
        5,
        0,
        0,
        0,
      ]),
    ),
    size,
  })),
});

const csvLines = (csv: string) => csv.trimEnd().split("\r\n").slice(1);

/** The line count a file promises at its top. */
const promisedLines = (csv: string) =>
  Number(/,info,,lines,.*?,count,(\d+)/.exec(csv)?.[1]);

describe("Advanced Analytics admin routes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["/capabilities", "analyst", 200],
    ["/capabilities", "root", 200],
    ["/capabilities", "translator", 403],
    ["/capabilities", "publicModerator", 403],
    ["/capabilities", "guest", 403],
    ["/overview", "analyst", 200],
    ["/overview", "translator", 403],
    ["/overview", "publicModerator", 403],
    ["/overview", "guest", 403],
    ["/members", "contentless", 200],
    ["/members/export", "exportOnly", 403],
    ["/content", "contentless", 403],
    ["/content/breakdown", "analyst", 200],
    ["/content/breakdown", "contentless", 403],
    ["/content/breakdown", "translator", 403],
    ["/moderation", "analyst", 403],
    ["/moderation", "moderation", 200],
    ["/moderation", "root", 200],
    ["/content/export", "analyst", 403],
    ["/content/export", "exporter", 200],
    ["/content/export", "publicModerator", 403],
    ["/content/export", "guest", 403],
    ["/moderation/export", "exporter", 403],
    ["/moderation/export", "moderation", 403],
    ["/moderation/export", "moderationExporter", 200],
  ] as const)("answers %s for %s with %i", async (path, admin, status) => {
    const h = await harness();

    expect((await h.get(admin, path)).status).toBe(status);
  });

  it("only opens a registered plugin report for staff with its source and reuses a metric across panels", async () => {
    let reads = 0;
    const report = defineAnalyticsReport({
      id: "sales",
      sources: ["guarded"],
      filters: { section: true },
      metrics: {
        orders: defineAnalyticsMetric({
          unit: "count",
          read: async ({ sources }) => {
            reads++;
            expect(sources.map(source => source.key)).toEqual([
              `${PLUGIN}:guarded`,
            ]);
            return await Promise.resolve(() => knownValue(7));
          },
        }),
      },
      panels: [
        { type: "kpi", metrics: ["orders"] },
        { type: "trend", id: "orders", metrics: ["orders"] },
      ],
    });
    const path = "/p-vitnode--example--sales";
    const h = await harness({ reports: [report] });
    for (const suffix of ["", "/breakdown", "/export"]) {
      expect((await h.get("partial", path + suffix)).status).toBe(403);
      expect((await (await harness()).get("root", path + suffix)).status).toBe(
        403,
      );
    }
    expect((await h.get("analyst", path + "/export")).status).toBe(403);
    expect(
      (await h.get("analyst", path + "?section=" + PLUGIN + ":open.1")).status,
    ).toBe(400);
    expect((await h.get("analyst", "/capabilities")).status).toBe(200);
    expect(reads).toBe(0);
    const data = (await (
      await h.get("analyst", path)
    ).json()) as AnalyticsReport;
    expect(data.kpis[0].current.value).toBe(7);
    expect(data.charts[0].series[0].points[0].value).toBe(7);
    expect(reads).toBe(1);
    expect((await h.get("exporter", path + "/export")).status).toBe(200);
  });

  it("keeps reports out of every cache", async () => {
    const h = await harness();

    for (const path of ["/capabilities", "/members", "/members/export"]) {
      const res = await h.get("exporter", path);

      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it.each([
    [
      "root",
      true,
      ["overview", "members", "retention", "content", "moderation"],
      ["open", "guarded"],
      2,
    ],
    [
      "partial",
      true,
      ["overview", "members", "retention", "content"],
      ["open"],
      1,
    ],
    ["contentless", true, ["overview", "members", "retention"], [], undefined],
    [
      "analyst",
      false,
      ["overview", "members", "retention", "content"],
      ["open", "guarded"],
      1,
    ],
  ] as const)(
    "tells %s what they may open",
    async (admin, canExport, reports, sources, sections) => {
      const h = await harness();

      const body = (await (await h.get(admin, "/capabilities")).json()) as {
        canExport: boolean;
        reports: string[];
        sources: { key: string; sections: unknown[] }[];
      };

      expect(body.canExport).toBe(canExport);
      expect(body.reports).toEqual(reports);
      expect(body.sources.map(({ key }) => key)).toEqual(
        sources.map(id => `${PLUGIN}:${id}`),
      );
      expect(body.sources.at(0)?.sections.length).toBe(sections);
    },
  );

  it.each([
    ["a type that does not exist", `type=${PLUGIN}:nothing`],
    ["a type they may not see", `type=${PLUGIN}:guarded`],
    ["a section that does not exist", `section=${PLUGIN}:open.9`],
    ["a section they may not see", `section=${PLUGIN}:open.2`],
  ])("refuses %s in the same words", async (_label, query) => {
    const h = await harness();

    for (const path of ["/content", "/content/breakdown", "/content/export"]) {
      const res = await h.get("partial", `${path}?${query}`);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ code: "invalid_filter" });
    }
    expect(h.statements).toEqual([]);
  });

  it("says when content the admin may not see is left out", async () => {
    const h = await harness();
    const notices = async (admin: Staff) =>
      ((await (await h.get(admin, "/content")).json()) as AnalyticsReport)
        .notices;

    expect(await notices("root")).toEqual([]);
    expect(await notices("partial")).toEqual(["restricted_content"]);
  });

  it("fails as a whole when a source fails", async () => {
    const h = await harness({
      read: async () => await Promise.reject(new Error("down")),
    });

    expect((await h.get("analyst", "/content")).status).toBe(500);
    expect((await h.get("partial", "/overview")).status).toBe(500);
  });

  it("exports the report that was read, and refuses once it changed", async () => {
    const h = await harness();
    const { cutoff, revision } = (await (
      await h.get("exporter", "/members")
    ).json()) as AnalyticsReport;
    const same = `/members/export?cutoff=${cutoff}&revision=${revision}`;

    const res = await h.get("exporter", same);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="vitnode-analytics-members-2026-01-31_2026-03-01.csv"',
    );
    await res.text();

    for (const path of [
      `/members/export?cutoff=${cutoff}&revision=${"0".repeat(64)}`,
      "/members/export?cutoff=2026-02-28T00:00:00.000Z",
    ]) {
      const stale = await h.get("exporter", path);

      expect(stale.status).toBe(409);
      expect(await stale.json()).toEqual({ code: "stale" });
    }
    expect(h.audits()).toHaveLength(1);
  });

  it("exports every ranked item and logs what left, without the numbers", async () => {
    const h = await harness({ rows: itemRanking(2, 1) });

    const csv = await (await h.get("exporter", "/content/export")).text();
    const lines = csvLines(csv);

    for (const id of ["0-0", "0-1", "1-0"]) {
      expect(csv).toContain(`'=item ${id}`);
    }
    expect(promisedLines(csv)).toBe(lines.length);
    expect(
      h.statements.filter(text => text.includes("analytics:item")),
    ).toHaveLength(1);
    expect(h.audits()).toEqual([
      expect.objectContaining({
        action: "analytics.exported",
        metadata: {
          end: "2026-03-01",
          filters: expect.any(Object),
          report: "content",
          rows: lines.length,
          start: "2026-01-31",
        },
        targetId: "content",
        targetType: "analytics_report",
      }),
    ]);
  });

  it("holds no connection while it looks up titles or the client reads", async () => {
    const open: number[] = [];
    const h: Awaited<ReturnType<typeof harness>> = await harness({
      describe: async () => {
        open.push(h.openTransactions());

        return await Promise.resolve(new Map());
      },
      rows: itemRanking(1, 1, 1),
    });

    const res = await h.get("exporter", "/content/export");
    const reader = res.body?.getReader();
    while (!(await reader?.read())?.done) open.push(h.openTransactions());

    expect(open.length).toBeGreaterThan(3);
    expect(new Set(open)).toEqual(new Set([0]));
  });

  it("stops looking up titles once the client leaves", async () => {
    let lookups = 0;
    const h = await harness({
      describe: async () => {
        lookups += 1;

        return await Promise.resolve(new Map());
      },
      rows: itemRanking(...Array.from({ length: 50 }, () => 1)),
    });

    const res = await h.get("exporter", "/content/export");
    await res.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(lookups).toBeLessThan(5);
  });

  it("reads one export at a time, and goes on after one that failed", async () => {
    let calls = 0;
    let most = 0;
    let running = 0;
    const h = await harness();
    Object.defineProperty(h.answers, "item-ranking", {
      get: async () => {
        calls += 1;
        const first = calls === 1;
        running += 1;
        most = Math.max(most, running);
        await new Promise(resolve => setTimeout(resolve, 2));
        running -= 1;
        if (first) throw new Error("down");

        return itemRanking(1)["item-ranking"];
      },
    });

    const statuses = await Promise.all(
      [1, 2, 3].map(
        async () => (await h.get("exporter", "/content/export")).status,
      ),
    );

    expect(statuses.toSorted((a, b) => a - b)).toEqual([200, 200, 500]);
    expect(most).toBe(1);
  });

  it("breaks the download when a title lookup fails", async () => {
    const h = await harness({
      describe: async (_c, { ids }) =>
        ids.includes("1-0")
          ? await Promise.reject(new Error("down"))
          : await Promise.resolve(new Map()),
      rows: itemRanking(1, 1),
    });

    const res = await h.get("exporter", "/content/export");

    await expect(res.text()).rejects.toThrow("down");
  });

  it("exports today while views keep arriving, and says it is provisional", async () => {
    const h = await harness({ rows: itemRanking(1) });
    const { cutoff, revision } = (await (
      await h.get("exporter", "/content?range=today")
    ).json()) as AnalyticsReport;
    const path = `/content/export?range=today&cutoff=${cutoff}&revision=${revision}`;
    Object.assign(h.answers, itemRanking(3));

    const res = await h.get("exporter", path);
    const csv = await res.text();

    expect(res.status).toBe(200);
    expect(csv).toContain(",info,,provisional,true,");
    expect(promisedLines(csv)).toBe(csvLines(csv).length);
    // Somebody who may see less content gets no file under that revision.
    expect((await h.get("partial", path)).status).toBe(409);
  });
});
