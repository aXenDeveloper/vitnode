import type { Context } from "hono";

import { OpenAPIHono, z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { core_admin_sessions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_users } from "@/database/users";
import {
  adminSessionRow,
  setAdminSessionState,
  TEST_ADMIN_SESSION_POLICY,
} from "@/tests/admin-session";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { assertRecentAdminAuth } from "./admin-recent-auth";
import { coreStaffPermissions } from "./core-staff-permissions";
import { buildRoute } from "./route";

const ADMIN = { id: 7, name: "Admin", roleId: 3 };
const CAN_EDIT = {
  module: "users",
  permission: "can_edit",
  plugin: "@vitnode/core",
};

describe("a confirmed identity is not a permission", () => {
  it("stops the write when the permission goes between confirmation and submission", async () => {
    const cache = createTestCache();
    await grantStaffPermissions(cache, {
      permissions: [CAN_EDIT],
      userId: ADMIN.id,
    });
    const row = adminSessionRow(ADMIN.id, { lastAuthenticatedAt: new Date() });
    const memory = createMemoryDb([
      [core_users, [{ ...ADMIN, headline: null }]],
      [core_admin_sessions, [row]],
      [core_audit_logs, []],
    ]);
    const route = buildRoute({
      adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
      handler: async c => {
        await assertRecentAdminAuth(c);
        await c
          .get("db")
          .update(core_users)
          .set({ headline: "written" })
          .where(eq(core_users.id, ADMIN.id));

        return c.json({}, 200);
      },
      pluginId: "@vitnode/core",
      route: {
        method: "post",
        path: "/write",
        responses: {
          200: {
            content: { "application/json": { schema: z.object({}) } },
            description: "OK",
          },
        },
      },
    });
    const app = new OpenAPIHono();
    app.use("*", async (c: Context, next) => {
      c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
      c.set("cache", cache);
      c.set("db", memory.db as unknown as Context["var"]["db"]);
      c.set("core", {
        auditActions: [],
        authorization: { adminSession: TEST_ADMIN_SESSION_POLICY },
      } as unknown as Context["var"]["core"]);
      setAdminSessionState(c, row);
      await next();
    });
    app.openapi(route.route, route.handler as never);

    expect((await app.request("/write", { method: "POST" })).status).toBe(200);
    await memory.db.update(core_users).set({ headline: null });

    // The grant is revoked while the confirmation is still fresh.
    await grantStaffPermissions(cache, { permissions: [], userId: ADMIN.id });
    const refused = await app.request("/write", { method: "POST" });

    expect(refused.status).toBe(403);
    expect(await refused.text()).not.toContain("ADMIN_REAUTH");
    expect(memory.rows(core_users)[0]?.headline).toBeNull();
  });
});
