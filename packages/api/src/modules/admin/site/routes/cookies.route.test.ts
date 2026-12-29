import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_audit_logs } from "@/database/audit";
import { core_cookie_consent_settings } from "@/database/cookie-consent";
import { core_users } from "@/database/users";
import { defineCookieConsentIntegration } from "@/lib/cookie-consent";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { showCookieConsentAdminRoute } from "./cookies-show.route";
import { updateCookieConsentAdminRoute } from "./cookies-update.route";

const ADMIN = { id: 1, name: "Admin", nameCode: "admin", roleId: 1 };

const permission = (name: "can_manage" | "can_view"): PermissionsStaffArgs => ({
  module: "cookie_consent",
  permission: name,
  plugin: "@vitnode/core",
});

const stats = defineCookieConsentIntegration({
  id: "test-stats",
  service: "Test stats",
  provider: { name: "Test Ltd." },
  purposes: ["analytics"],
  revision: 1,
  description: "Counts visits.",
  storage: [],
  events: [],
  cleanup: { storage: "complete" },
});

const pixel = defineCookieConsentIntegration({
  ...stats,
  id: "test-pixel",
  purposes: ["marketing"],
  service: "Test pixel",
});

const SETTINGS = {
  copy: {
    title: [
      { languageCode: "en", value: "Cookies at Brew Corner" },
      { languageCode: "pl", value: "Pliki cookie w Brew Corner" },
    ],
  },
  enabledIntegrations: ["test-stats"],
  lifetimeDays: 90,
  policyUrl: "/privacy",
};

const createWorld = async (permissions: PermissionsStaffArgs[]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: ADMIN.id });
  const memory = createMemoryDb([
    [core_users, [{ ...ADMIN, email: "admin@test.com" }]],
    [core_cookie_consent_settings, []],
    [core_audit_logs, []],
  ]);
  const emitted: unknown[] = [];
  const core = {
    authorization: {
      adminCookieName: "vitnode_auth_admin",
      cookie_expires: 86_400_000,
      cookieName: "vitnode_auth",
      deviceCookieExpires: 86_400_000,
      deviceCookieName: "vitnode_device",
    },
    cookieConsent: {
      integrations: [
        { descriptor: stats },
        { descriptor: pixel, isConfigured: () => false },
      ],
      recordRetentionDays: 365,
    },
  };
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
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
    showCookieConsentAdminRoute,
    updateCookieConsentAdminRoute,
  ]) {
    admin.openapi(built.route, built.handler as never);
  }
  app.route("/admin/site", admin);

  const put = async (body: object) =>
    await app.request("/admin/site/cookies", {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
      method: "PUT",
    });

  return { app, emitted, memory, put };
};

describe("Cookies & privacy admin routes", () => {
  it.each([
    ["GET without any permission", "GET", []],
    ["PUT with view only", "PUT", [permission("can_view")]],
  ] as const)("refuses %s with 403", async (_, method, permissions) => {
    const { app } = await createWorld([...permissions]);
    const response = await app.request("/admin/site/cookies", {
      ...(method === "PUT"
        ? { body: JSON.stringify({ revision: 0, settings: SETTINGS }) }
        : {}),
      headers: { "Content-Type": "application/json" },
      method,
    });

    expect(response.status).toBe(403);
  });

  it("lists every registered integration with its status, nothing enabled by default", async () => {
    const { app } = await createWorld([permission("can_view")]);
    const response = await app.request("/admin/site/cookies");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      activePurposes: [],
      integrations: [
        { configured: true, enabled: false, id: "test-stats" },
        { configured: false, enabled: false, id: "test-pixel" },
      ],
      policyVersion: "none",
      revision: 0,
    });
  });

  it("saves, audits and announces a change, then refuses the stale revision", async () => {
    const world = await createWorld([
      permission("can_view"),
      permission("can_manage"),
    ]);
    const saved = await world.put({ revision: 0, settings: SETTINGS });

    expect(saved.status).toBe(200);
    const body = await saved.json();
    expect(body).toMatchObject({ changed: true, revision: 1 });
    expect(world.memory.rows(core_cookie_consent_settings)).toEqual([
      expect.objectContaining({
        enabledIntegrations: ["test-stats"],
        lifetimeDays: 90,
        updatedById: ADMIN.id,
      }),
    ]);
    expect(world.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "settings.updated",
        targetId: "cookie_consent",
      }),
    ]);
    expect(world.emitted).toEqual([
      expect.objectContaining({
        enabledIntegrations: ["test-stats"],
        policyChanged: true,
        policyVersion: body.policyVersion,
      }),
    ]);

    expect((await world.put({ revision: 0, settings: SETTINGS })).status).toBe(
      409,
    );
  });

  it("keeps the policy version when only wording changes", async () => {
    const world = await createWorld([
      permission("can_view"),
      permission("can_manage"),
    ]);
    const first = await (
      await world.put({ revision: 0, settings: SETTINGS })
    ).json();
    const second = await (
      await world.put({
        revision: 1,
        settings: { ...SETTINGS, copy: {}, lifetimeDays: 30 },
      })
    ).json();

    expect(second).toMatchObject({ changed: true, revision: 2 });
    expect(second.policyVersion).toBe(first.policyVersion);
    expect(world.emitted.at(-1)).toMatchObject({ policyChanged: false });
  });

  it.each([
    ["an unregistered integration", { enabledIntegrations: ["unknown-sdk"] }],
    ["a script URL as the policy link", { policyUrl: "javascript:alert(1)" }],
    ["an unknown key", { script: "<script>" }],
  ])("refuses %s with 400", async (_, patch) => {
    const world = await createWorld([
      permission("can_view"),
      permission("can_manage"),
    ]);
    const response = await world.put({
      revision: 0,
      settings: { ...SETTINGS, ...patch },
    });

    expect(response.status).toBe(400);
    expect(world.memory.rows(core_cookie_consent_settings)).toEqual([]);
  });
});
