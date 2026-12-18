import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { SiteNavigationDocument } from "@/lib/site-navigation";

import { core_audit_logs } from "@/database/audit";
import {
  core_site_navigation,
  core_site_settings,
  core_site_status,
} from "@/database/site";
import { core_users } from "@/database/users";
import { IN_PROCESS_REQUEST_SCOPE } from "@/lib/request-scope";
import { siteNavigationRoute } from "@/modules/site/routes/navigation.route";
import { siteSettingsRoute } from "@/modules/site/routes/settings.route";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { showSiteNavigationAdminRoute } from "./navigation-show.route";
import { updateSiteNavigationAdminRoute } from "./navigation-update.route";

const ADMIN = { id: 1, name: "Admin", nameCode: "admin", roleId: 1 };

const MANAGE: PermissionsStaffArgs = {
  module: "site_navigation",
  permission: "can_manage",
  plugin: "@vitnode/core",
};

const DOCUMENT: SiteNavigationDocument = {
  header: [
    {
      href: "/forum",
      icon: "messages-square",
      id: "forum",
      label: [
        { languageCode: "en", value: "Forum" },
        // A language that is not enabled any more keeps its text.
        { languageCode: "xx", value: "Forum (xx)" },
      ],
    },
    {
      href: "/docs",
      id: "docs",
      items: [
        {
          description: [{ languageCode: "en", value: "Guides" }],
          href: "https://example.com/guides",
          id: "guides",
          isOpenInNewTab: true,
          label: [{ languageCode: "en", value: "Guides" }],
        },
      ],
      label: [{ languageCode: "en", value: "Docs" }],
    },
  ],
  mobileBottomBar: [
    {
      href: "/forum",
      id: "forum-shortcut",
      label: [{ languageCode: "en", value: "Forum" }],
    },
  ],
};

const createWorld = async ({
  offline = false,
  permissions = [MANAGE],
}: { offline?: boolean; permissions?: PermissionsStaffArgs[] } = {}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: ADMIN.id });
  const memory = createMemoryDb([
    [core_users, [{ ...ADMIN, email: "admin@test.com" }]],
    [core_site_navigation, []],
    [core_site_settings, []],
    [
      core_site_status,
      offline
        ? [
            {
              changedAt: new Date(),
              id: 1,
              message: [],
              offline: true,
              showCountdown: false,
              updatedAt: new Date(),
            },
          ]
        : [],
    ],
    [core_audit_logs, []],
  ]);
  const emitted: unknown[] = [];
  const core = {
    i18n: { defaultLocale: "en", locales: [{ code: "en" }] },
    metadata: { title: "API title" },
  };

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    if (c.req.header("x-guest") === undefined) {
      c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
    }
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("core", core as unknown as Context["var"]["core"]);
    c.set("events", {
      emit: async (_event: unknown, payload: unknown) => {
        emitted.push(payload);
        await Promise.resolve();
      },
    } as unknown as Context["var"]["events"]);
    await next();
  });
  const admin = new OpenAPIHono();
  for (const built of [
    showSiteNavigationAdminRoute,
    updateSiteNavigationAdminRoute,
  ]) {
    admin.openapi(built.route, built.handler as never);
  }
  const site = new OpenAPIHono();
  site.openapi(siteNavigationRoute.route, siteNavigationRoute.handler);
  site.openapi(siteSettingsRoute.route, siteSettingsRoute.handler as never);
  app.route("/admin/site", admin);
  app.route("/site", site);

  const put = async (body: object) =>
    await app.request("/admin/site/navigation", {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });
  const guest = async (path: string, headers: Record<string, string> = {}) =>
    await app.request(`/site${path}`, {
      headers: { "x-guest": "1", ...headers },
    });

  return { app, cache, emitted, guest, memory, put };
};

describe("Navigation admin routes", () => {
  let world: Awaited<ReturnType<typeof createWorld>>;
  beforeEach(async () => {
    world = await createWorld();
  });

  it.each([
    ["GET", undefined],
    ["PUT", { document: null, revision: 0 }],
  ])("%s /navigation needs the navigation permission", async (method, body) => {
    const { app } = await createWorld({
      permissions: [
        {
          module: "site_settings",
          permission: "can_manage",
          plugin: "@vitnode/core",
        },
      ],
    });
    const response = await app.request("/admin/site/navigation", {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { "Content-Type": "application/json" },
      method,
    });

    expect(response.status).toBe(403);
  });

  it("starts at revision 0, inheriting the configured menus", async () => {
    const response = await world.app.request("/admin/site/navigation");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      document: null,
      revision: 0,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it("publishes both menus in one write, audited and announced", async () => {
    const response = await world.put({ document: DOCUMENT, revision: 0 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ changed: true, revision: 1 });
    expect(world.memory.rows(core_site_navigation)).toEqual([
      expect.objectContaining({
        document: DOCUMENT,
        revision: 1,
        updatedById: ADMIN.id,
      }),
    ]);
    expect(world.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "settings.updated",
        targetId: "site_navigation",
        targetType: "settings",
      }),
    ]);
    expect(world.emitted).toEqual([
      { mode: "override", revision: 1, updatedById: ADMIN.id },
    ]);
    expect(
      await (await world.app.request("/admin/site/navigation")).json(),
    ).toMatchObject({
      document: DOCUMENT,
      revision: 1,
      updatedBy: { id: ADMIN.id },
    });
  });

  it("refuses a save against an older revision with 409", async () => {
    await world.put({ document: DOCUMENT, revision: 0 });
    const stale = await world.put({
      document: { header: [], mobileBottomBar: [] },
      revision: 0,
    });

    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ code: "STALE_REVISION", revision: 1 });
    expect(world.memory.rows(core_site_navigation)[0]?.document).toEqual(
      DOCUMENT,
    );
  });

  it("lets only one of two concurrent first saves win", async () => {
    const responses = await Promise.all([
      world.put({ document: DOCUMENT, revision: 0 }),
      world.put({ document: { header: [], mobileBottomBar: [] }, revision: 0 }),
    ]);

    expect(
      responses.map(response => response.status).toSorted((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(world.memory.rows(core_site_navigation)).toHaveLength(1);
    expect(world.memory.rows(core_audit_logs)).toHaveLength(1);
  });

  it("writes nothing for an unchanged submission", async () => {
    await world.put({ document: DOCUMENT, revision: 0 });
    const again = await world.put({
      document: {
        ...DOCUMENT,
        // Whitespace and a blank translation normalize away.
        mobileBottomBar: [
          {
            href: " /forum ",
            id: "forum-shortcut",
            label: [
              { languageCode: "en", value: " Forum " },
              { languageCode: "pl", value: "  " },
            ],
          },
        ],
      },
      revision: 1,
    });

    expect(await again.json()).toEqual({ changed: false, revision: 1 });
    expect(world.memory.rows(core_audit_logs)).toHaveLength(1);
    expect(world.emitted).toHaveLength(1);
  });

  it("tells an empty menu apart from the configured one, and restores it as a new revision", async () => {
    await world.put({
      document: { header: [], mobileBottomBar: [] },
      revision: 0,
    });
    expect(await (await world.guest("/navigation")).json()).toEqual({
      header: [],
      mobileBottomBar: [],
      mode: "override",
      revision: 1,
    });

    const reset = await world.put({ document: null, revision: 1 });

    expect(await reset.json()).toEqual({ changed: true, revision: 2 });
    expect(world.memory.rows(core_site_navigation)[0]).toMatchObject({
      document: null,
      revision: 2,
    });
    expect(world.emitted.at(-1)).toMatchObject({ mode: "inherit" });
    expect(await (await world.guest("/navigation")).json()).toEqual({
      mode: "inherit",
      revision: 2,
    });
  });

  it.each([
    [
      "a missing default-language label",
      { ...DOCUMENT.mobileBottomBar[0], label: [] },
      "label_required",
    ],
    [
      "a mobile label over its hard limit",
      {
        ...DOCUMENT.mobileBottomBar[0],
        label: [{ languageCode: "en", value: "x".repeat(41) }],
      },
      "label_over_limit",
    ],
    [
      "a plain-http link",
      { ...DOCUMENT.mobileBottomBar[0], href: "http://example.com" },
      "href_invalid",
    ],
    [
      "an icon outside the catalog",
      { ...DOCUMENT.mobileBottomBar[0], icon: "skull" },
      "icon_unknown",
    ],
  ])("refuses %s with 400 and the issue", async (_, shortcut, code) => {
    const response = await world.put({
      document: { header: [], mobileBottomBar: [shortcut] },
      revision: 0,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "INVALID_NAVIGATION",
      issues: [
        expect.objectContaining({
          code,
          path: ["mobileBottomBar", 0, expect.any(String)],
        }),
      ],
    });
    expect(world.memory.rows(core_site_navigation)).toEqual([]);
  });

  it("accepts a mobile label over the recommendation but within the limit", async () => {
    const response = await world.put({
      document: {
        header: [],
        mobileBottomBar: [
          {
            ...DOCUMENT.mobileBottomBar[0],
            label: [{ languageCode: "en", value: "x".repeat(20) }],
          },
        ],
      },
      revision: 0,
    });

    expect(response.status).toBe(200);
  });
});

describe("GET /navigation (public)", () => {
  it("answers the inherit state before any save, tagged for the page cache", async () => {
    const world = await createWorld();
    const response = await world.guest("/navigation");

    expect(await response.json()).toEqual({ mode: "inherit", revision: 0 });
    expect(
      decodeURIComponent(response.headers.get("x-vitnode-cache-tags") ?? ""),
    ).toContain("core:site-navigation");
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it("answers 304 to the current ETag, and 200 once a save changes it", async () => {
    const world = await createWorld();
    await world.put({ document: DOCUMENT, revision: 0 });
    const first = await world.guest("/navigation");
    const etag = first.headers.get("etag") ?? "";

    expect(etag).toMatch(/^"nav-1-override-/);
    expect(
      (await world.guest("/navigation", { "if-none-match": etag })).status,
    ).toBe(304);

    await world.put({ document: null, revision: 1 });
    const changed = await world.guest("/navigation", { "if-none-match": etag });

    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
  });

  it("leaves staff identity out", async () => {
    const world = await createWorld();
    await world.put({ document: DOCUMENT, revision: 0 });

    expect(
      JSON.stringify(await (await world.guest("/navigation")).json()),
    ).not.toMatch(/updatedBy|Admin/);
  });
});

describe("GET /settings?include=navigation", () => {
  it("adds the menus only when asked", async () => {
    const world = await createWorld();
    await world.put({ document: DOCUMENT, revision: 0 });

    const plain = await (await world.guest("/settings")).json();
    const included = await world.guest("/settings?include=navigation");

    expect(plain).not.toHaveProperty("navigation");
    expect(await included.json()).toMatchObject({
      navigation: { mode: "override", revision: 1 },
    });
    expect(
      decodeURIComponent(included.headers.get("x-vitnode-cache-tags") ?? ""),
    ).toContain("core:site-navigation");
  });

  it("shares only site data across one render and checks access for each caller", async () => {
    const { app, cache } = await createWorld({ offline: true });
    const env = { [IN_PROCESS_REQUEST_SCOPE]: {} };
    const entry = vi.spyOn(cache, "entry");
    const path = "/site/settings?include=navigation";
    const guest = { headers: { "x-guest": "1" } };

    const [staff, publicView] = await Promise.all([
      app.request(path, {}, env),
      app.request(path, guest, env),
    ]);
    expect(await staff.json()).toHaveProperty("navigation");
    expect(await publicView.json()).not.toHaveProperty("navigation");
    expect((await app.request("/site/navigation", guest, env)).status).toBe(
      503,
    );
    expect((await app.request("/site/navigation", {}, env)).status).toBe(200);
    const reads = (name: string) =>
      entry.mock.calls.filter(([definition]) => definition.name === name)
        .length;
    expect(reads("site.status")).toBe(1);
    expect(reads("site.settings")).toBe(1);
    expect(reads("site.navigation.snapshot")).toBe(1);

    await app.request(path, guest, { [IN_PROCESS_REQUEST_SCOPE]: {} });
    expect(reads("site.status")).toBe(2);
    expect(reads("site.settings")).toBe(2);
  });

  it("withholds the menus from guests of an offline site, uncacheably", async () => {
    const world = await createWorld({ offline: true });
    const response = await world.guest("/settings?include=navigation");

    expect(await response.json()).not.toHaveProperty("navigation");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
