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
  core_analytics_active_days,
  core_analytics_coverage,
  core_analytics_state,
} from "@/database/analytics";
import { core_audit_logs } from "@/database/audit";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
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
  read,
  rows = {},
}: {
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
  let fetched = false;
  const db: Record<string, unknown> = {
    ...memory.db,
    execute: async (query: SQL) => {
      const text = dialect.sqlToQuery(query).sql;
      statements.push(text);
      if (text.startsWith("fetch")) {
        const page = fetched ? [] : (answers.items ?? []);
        fetched = true;

        return await Promise.resolve(page);
      }
      const [, name = ""] = /^\/\* analytics:([\w-]+)/.exec(text) ?? [];

      return await Promise.resolve(answers[name] ?? []);
    },
    transaction: async <T>(run: (tx: unknown) => Promise<T>) => await run(db),
  };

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
        sources: [
          source("open", testCategoryContentType.id, read && { read }),
          source("guarded", testLocalizedCategoryContentType.id),
        ].map(definition => ({ definition, pluginId: PLUGIN })),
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
    audits: () => memory.rows(core_audit_logs),
    get: async (admin: Staff, path: string) =>
      await app.request(path, { headers: { "x-admin": admin } }),
    statements,
  };
};

const rankedItem = (id: string) => ({
  id,
  publishedAt: "2026-02-01T00:00:00.000Z",
  reactions: 0,
  reactionsBefore: 0,
  source: 0,
  total: 1,
  views: 5,
  viewsBefore: 0,
});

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
    const h = await harness({
      rows: {
        items: [rankedItem("1"), rankedItem("2")].map(row => ({
          ...row,
          total: 2,
        })),
      },
    });

    const csv = await (await h.get("exporter", "/content/export")).text();
    const lines = csv.trimEnd().split("\r\n");

    expect(csv).toContain("'=item 1");
    expect(csv).toContain("'=item 2");
    expect(h.audits()).toEqual([
      expect.objectContaining({
        action: "analytics.exported",
        metadata: {
          end: "2026-03-01",
          filters: expect.any(Object),
          report: "content",
          rows: lines.length - 1,
          start: "2026-01-31",
        },
        targetId: "content",
        targetType: "analytics_report",
      }),
    ]);
  });

  it("breaks the download rather than ending it early", async () => {
    const h = await harness({
      rows: { items: [{ ...rankedItem("1"), total: 2 }] },
    });

    const res = await h.get("exporter", "/content/export");

    await expect(res.text()).rejects.toThrow("1 of 2");
  });
});
