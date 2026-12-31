import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_audit_logs } from "@/database/audit";
import { core_files } from "@/database/files";
import { core_site_settings } from "@/database/site";
import { core_users } from "@/database/users";
import { siteSettingsRoute } from "@/modules/site/routes/settings.route";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { showSiteSettingsAdminRoute } from "./general-show.route";
import { updateSiteSettingsAdminRoute } from "./general-update.route";

const ADMIN = { id: 1, name: "Admin", nameCode: "admin", roleId: 1 };

const MANAGE: PermissionsStaffArgs = {
  module: "site_settings",
  permission: "can_manage",
  plugin: "@vitnode/core",
};

const file = (id: number, overrides: Record<string, unknown> = {}) => ({
  createdAt: new Date(),
  folder: "branding",
  id,
  key: `branding/${String(id)}.png`,
  metadata: { height: 64, width: 256 },
  mimeType: "image/png",
  name: `logo-${String(id)}.png`,
  size: 100,
  userId: ADMIN.id,
  visibility: "public",
  ...overrides,
});

const createWorld = async ({
  permissions = [MANAGE],
}: { permissions?: PermissionsStaffArgs[] } = {}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: ADMIN.id });
  const memory = createMemoryDb([
    [core_users, [{ ...ADMIN, email: "admin@test.com" }]],
    [core_files, [file(10), file(11, { visibility: "private" })]],
    [core_site_settings, []],
    [core_audit_logs, []],
  ]);
  const emitted: unknown[] = [];
  const core = {
    metadata: { title: "API title" },
    storage: {
      adapter: { getUrl: (key: string) => `https://cdn.test/${key}` },
    },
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
  for (const built of [
    showSiteSettingsAdminRoute,
    updateSiteSettingsAdminRoute,
    siteSettingsRoute,
  ]) {
    app.openapi(built.route, built.handler as never);
  }

  const put = async (body: object) =>
    await app.request("/general", {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });

  return { app, core, emitted, memory, put };
};

describe("General settings admin routes", () => {
  let world: Awaited<ReturnType<typeof createWorld>>;
  beforeEach(async () => {
    world = await createWorld();
  });

  it.each([
    ["GET", "/general", undefined],
    ["PUT", "/general", { overrides: {}, revision: 0 }],
  ])(
    "%s %s needs the General settings permission",
    async (method, path, body) => {
      const { app } = await createWorld({
        permissions: [
          { module: "system", permission: "can_view", plugin: "@vitnode/core" },
        ],
      });
      const response = await app.request(path, {
        ...(body ? { body: JSON.stringify(body) } : {}),
        headers: { "Content-Type": "application/json" },
        method,
      });

      expect(response.status).toBe(403);
    },
  );

  it("starts from revision 0 with every value inherited", async () => {
    const response = await world.app.request("/general");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      apiDefaults: { title: "API title" },
      images: [],
      overrides: {},
      revision: 0,
      updatedBy: null,
    });
  });

  it("publishes a save in one write, audited and announced", async () => {
    const response = await world.put({
      overrides: {
        description: "x".repeat(200),
        logo: { fileId: 10 },
        siteName: "Kraków Makers",
        twitterSite: "@makers",
      },
      revision: 0,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ changed: true, revision: 1 });
    expect(world.memory.rows(core_site_settings)).toEqual([
      expect.objectContaining({
        logoFileId: 10,
        overrides: {
          description: "x".repeat(200),
          siteName: "Kraków Makers",
          twitterSite: "makers",
        },
        revision: 1,
        updatedById: ADMIN.id,
      }),
    ]);
    expect(world.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "settings.updated",
        targetId: "site_general",
        targetType: "settings",
      }),
    ]);
    expect(world.emitted).toEqual([{ revision: 1, updatedById: ADMIN.id }]);
  });

  it("refuses a save against an older revision with 409 and the stored one", async () => {
    await world.put({ overrides: { siteName: "First" }, revision: 0 });
    const stale = await world.put({
      overrides: { siteName: "Second" },
      revision: 0,
    });

    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ code: "STALE_REVISION", revision: 1 });
    expect(world.memory.rows(core_site_settings)[0]?.overrides).toEqual({
      siteName: "First",
    });
  });

  it("writes nothing for an unchanged submission", async () => {
    await world.put({ overrides: { siteName: "Same" }, revision: 0 });
    const again = await world.put({
      overrides: { siteName: " Same " },
      revision: 1,
    });

    expect(await again.json()).toEqual({ changed: false, revision: 1 });
    expect(world.memory.rows(core_audit_logs)).toHaveLength(1);
  });

  it("records a reset to the config defaults", async () => {
    await world.put({ overrides: { siteName: "Saved" }, revision: 0 });
    const reset = await world.put({ overrides: {}, revision: 1 });

    expect(await reset.json()).toEqual({ changed: true, revision: 2 });
    expect(world.memory.rows(core_audit_logs)).toHaveLength(2);
    expect(world.memory.rows(core_site_settings)[0]).toMatchObject({
      logoFileId: null,
      overrides: {},
    });
  });

  it.each([
    ["a private file", { logo: { fileId: 11 } }, "logo"],
    ["a missing file", { favicon: { fileId: 99 } }, "favicon"],
    [
      "an image that is not a generated app icon",
      { appIcon: { icon192FileId: 10, icon512FileId: 10 } },
      "appIcon",
    ],
  ])("refuses %s with 400", async (_, overrides, field) => {
    const response = await world.put({ overrides, revision: 0 });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: "INVALID_IMAGE", field });
    expect(world.memory.rows(core_site_settings)).toEqual([]);
  });

  it("refuses text over its hard limit, but not over the recommendation", async () => {
    expect(
      (
        await world.put({
          overrides: { siteName: "x".repeat(121) },
          revision: 0,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await world.put({
          overrides: { siteName: "x".repeat(61) },
          revision: 0,
        })
      ).status,
    ).toBe(200);
  });
});

describe("GET /settings (public)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers guests with public URLs and no staff identity or file ids", async () => {
    const world = await createWorld();
    await world.put({
      overrides: { logo: { fileId: 10 }, siteName: "Public name" },
      revision: 0,
    });
    const response = await world.app.request("/settings", {
      headers: { "x-guest": "1" },
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      logo: {
        height: 64,
        mimeType: "image/png",
        url: "https://cdn.test/branding/10.png",
        width: 256,
      },
      siteName: "Public name",
      version: "1",
    });
    expect(JSON.stringify(body)).not.toMatch(/fileId|updatedBy|Admin/);
    expect(
      decodeURIComponent(response.headers.get("x-vitnode-cache-tags") ?? ""),
    ).toContain("core:site-settings");
  });

  it("leaves out images whose URL the storage adapter cannot build", async () => {
    const world = await createWorld();
    await world.put({
      overrides: { logo: { fileId: 10 }, siteName: "Public name" },
      revision: 0,
    });
    world.core.storage.adapter.getUrl = () => {
      throw new Error("Missing storage configuration");
    };
    vi.spyOn(console, "error").mockImplementation(() => {
      // Expected: the failure is logged.
    });
    const response = await world.app.request("/settings");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      siteName: "Public name",
      version: "1",
    });
  });

  it("answers the empty state while nothing is saved", async () => {
    const world = await createWorld();

    expect(await (await world.app.request("/settings")).json()).toEqual({
      version: "0",
    });
  });
});
