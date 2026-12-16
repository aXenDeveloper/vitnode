import type { Context } from "hono";

import { OpenAPIHono, z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { core_admin_permissions, core_admin_sessions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { assertRecentAdminAuth } from "@/lib/admin-recent-auth";
import { buildRoute } from "@/lib/route";
import { PasswordModel } from "@/models/password";
import {
  adminSessionRow,
  setAdminSessionState,
  TEST_ADMIN_SESSION_POLICY,
} from "@/tests/admin-session";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import { ADMIN_REAUTH_MAX_FAILURES } from "../../../models/admin-reauth";
import { reauthPasswordAdminRoute } from "./routes/password.route";

const ADMIN = { email: "admin@test.com", id: 7, name: "Admin", roleId: 3 };
const PASSWORD = "correct horse battery staple";
const MINUTE = 60_000;

/** A sensitive change of its own: guarded, then one write. */
const sensitiveRoute = buildRoute({
  pluginId: "@vitnode/core",
  route: {
    method: "post",
    path: "/sensitive",
    responses: {
      200: {
        content: { "application/json": { schema: z.object({}) } },
        description: "OK",
      },
    },
  },
  handler: async c => {
    await assertRecentAdminAuth(c);
    await c
      .get("db")
      .update(core_users)
      .set({ name: "changed" })
      .where(eq(core_users.id, ADMIN.id));

    return c.json({}, 200);
  },
});

const harness = async ({
  lastAuthenticatedAt = null,
  password = PASSWORD,
  staff = true,
}: {
  lastAuthenticatedAt?: Date | null;
  password?: null | string;
  staff?: boolean;
} = {}) => {
  const hash = password
    ? await new PasswordModel().encryptPassword(password)
    : null;
  const row = adminSessionRow(ADMIN.id, { id: 41, lastAuthenticatedAt });
  const memory = createMemoryDb([
    [core_users, [{ ...ADMIN, password: hash }]],
    [core_users_secondary_roles, []],
    [core_roles, [{ id: 3, root: false }]],
    [
      core_admin_permissions,
      staff
        ? [
            {
              id: 1,
              permissions: [],
              protected: false,
              roleId: null,
              unrestricted: false,
              userId: ADMIN.id,
            },
          ]
        : [],
    ],
    [core_moderators_permissions, []],
    [core_admin_sessions, [row]],
    [core_audit_logs, []],
  ]);
  const cache = createTestCache();

  const app = new OpenAPIHono();
  app.use("*", async (c: Context, next) => {
    c.set("core", {
      auditActions: [],
      authorization: {
        ...SESSION_AUTHORIZATION,
        adminSession: TEST_ADMIN_SESSION_POLICY,
      },
    } as unknown as Context["var"]["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("cache", cache);
    c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
    c.set("ipAddress", "203.0.113.7");
    setAdminSessionState(c, row);
    await next();
  });
  app.openapi(
    reauthPasswordAdminRoute.route,
    reauthPasswordAdminRoute.handler as never,
  );
  app.openapi(sensitiveRoute.route, sensitiveRoute.handler as never);

  const confirm = async (value: string) =>
    await app.request("/password", {
      body: JSON.stringify({ password: value }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
  const change = async () =>
    await app.request("/sensitive", { method: "POST" });
  const session = () => memory.rows(core_admin_sessions)[0];
  const audit = () => memory.rows(core_audit_logs).map(entry => entry.action);
  const userName = () => memory.rows(core_users)[0]?.name;

  return { audit, change, confirm, memory, session, userName };
};

afterEach(() => {
  vi.useRealTimers();
});

describe("a sensitive change", () => {
  it("asks a session that never proved a credential, and writes nothing", async () => {
    const h = await harness();
    const response = await h.change();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      code: "ADMIN_REAUTH_REQUIRED",
      methods: ["password"],
    });
    expect(h.userName()).toBe(ADMIN.name);
    expect(h.audit()).toEqual(["admin_session.reauth_required"]);
  });

  it("goes through right after a sign-in", async () => {
    const h = await harness({ lastAuthenticatedAt: new Date() });

    expect((await h.change()).status).toBe(200);
    expect(h.userName()).toBe("changed");
  });

  it("asks again once the freshness window has passed", async () => {
    const h = await harness({
      lastAuthenticatedAt: new Date(Date.now() - 6 * MINUTE),
    });

    expect((await h.change()).status).toBe(403);
  });

  it("lists no method for an account with nothing to confirm with", async () => {
    const h = await harness({ password: null });

    expect(await (await h.change()).json()).toEqual({
      code: "ADMIN_REAUTH_REQUIRED",
      methods: [],
    });
  });

  it("refuses with the plain session denial once the session row is gone", async () => {
    const h = await harness({ lastAuthenticatedAt: new Date() });
    await h.memory.db.delete(core_admin_sessions);

    const response = await h.change();
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("ADMIN_REAUTH");
  });

  it("audits a stream of refusals once a minute, not once per request", async () => {
    const h = await harness();
    await h.change();
    await h.change();
    await h.change();

    expect(h.audit()).toEqual(["admin_session.reauth_required"]);
  });
});

describe("POST /admin/reauth/password", () => {
  it("confirms, then the change goes through exactly once", async () => {
    const h = await harness();
    expect((await h.change()).status).toBe(403);

    const response = await h.confirm(PASSWORD);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { freshUntil } = (await response.json()) as { freshUntil: string };
    expect(Date.parse(freshUntil)).toBeGreaterThan(Date.now() + 4 * MINUTE);

    expect((await h.change()).status).toBe(200);
    expect(h.audit()).toContain("admin_session.reauthenticated");
  });

  it("never restarts the lifetime or creates a session", async () => {
    const h = await harness();
    const before = { ...h.session() };

    await h.confirm(PASSWORD);

    expect(h.memory.rows(core_admin_sessions)).toHaveLength(1);
    expect(h.session()).toMatchObject({
      createdAt: before.createdAt,
      expiresAt: before.expiresAt,
      id: before.id,
      lastSeen: before.lastSeen,
    });
    expect(h.session()?.lastAuthenticatedAt).toBeInstanceOf(Date);
  });

  it("refuses a wrong password with a generic code and changes nothing", async () => {
    const h = await harness();
    const response = await h.confirm("wrong password");

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "ADMIN_REAUTH_FAILED" });
    expect(h.session()?.lastAuthenticatedAt).toBeNull();
    expect((await h.change()).status).toBe(403);
    expect(h.audit()).toContain("admin_session.reauth_failed");
  });

  it("refuses an account without a password the same way", async () => {
    const h = await harness({ password: null });

    expect(await (await h.confirm(PASSWORD)).json()).toEqual({
      code: "ADMIN_REAUTH_FAILED",
    });
  });

  it("refuses someone who lost admin access, even with the right password", async () => {
    const h = await harness({ staff: false });

    expect((await h.confirm(PASSWORD)).status).toBe(403);
    expect(h.session()?.lastAuthenticatedAt).toBeNull();
  });

  it("does not confirm a session that ended while the password was checked", async () => {
    const h = await harness();
    await h.memory.db
      .update(core_admin_sessions)
      .set({ expiresAt: new Date(Date.now() - 1) });

    expect((await h.confirm(PASSWORD)).status).toBe(403);
  });

  it(`pauses after ${ADMIN_REAUTH_MAX_FAILURES} failures, even for the right password`, async () => {
    const h = await harness();
    for (let attempt = 0; attempt < ADMIN_REAUTH_MAX_FAILURES; attempt += 1) {
      expect((await h.confirm("wrong")).status).toBe(403);
    }

    const response = await h.confirm(PASSWORD);
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(h.session()?.lastAuthenticatedAt).toBeNull();
  });

  it("reads no identity from the request body", async () => {
    const h = await harness();
    const response = await h.confirm(PASSWORD);

    expect(response.status).toBe(200);
    // Only `password` is accepted; an email or user id would be stripped.
    expect(
      reauthPasswordAdminRoute.route.request.body.content[
        "application/json"
      ].schema.keyof().options,
    ).toEqual(["password"]);
  });
});
