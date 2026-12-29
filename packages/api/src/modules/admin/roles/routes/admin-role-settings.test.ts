import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { expect, it, vi } from "vitest";

import { buildModule } from "@/builders";
import { core_admin_permissions } from "@/database/admins";
import { core_roles } from "@/database/roles";
import { updateRoleReactionsAdminRoute } from "@/modules/admin/reactions/routes/role.route";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { updateRoleSettingsAdminRoute } from "./settings.route";

const EDITOR = { id: 1, roleId: 2 };
const MEMBER_ROLE = 2;
const ADMIN_ROLE = 3;

const REACTIONS = {
  allowReact: false,
  allowReactOwnContent: false,
  maxReactionsPerItem: 1,
  reactionsPerDay: 5,
};

const put = async (path: string, body: object, permissions: string[]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: permissions.map(permission => ({
      module: "roles",
      permission,
      plugin: "@vitnode/core",
    })),
    userId: EDITOR.id,
  });
  const memory = createMemoryDb([
    [
      core_roles,
      [MEMBER_ROLE, ADMIN_ROLE].map(id => ({
        allowReact: true,
        allowReactOwnContent: true,
        guest: false,
        id,
        maxReactionsPerItem: 3,
        reactionsPerDay: 100,
        root: false,
      })),
    ],
    [core_admin_permissions, [{ permissions: [], roleId: ADMIN_ROLE }]],
  ]);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: EDITOR } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("core", { roleSettings: [] } as unknown as Context["var"]["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    await next();
  });
  app.route(
    "/",
    buildModule({
      name: "roles",
      routes: [updateRoleReactionsAdminRoute, updateRoleSettingsAdminRoute],
    }).hono,
  );
  const response = await app.request(path, {
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
    method: "PUT",
  });

  return response.status;
};

it.each<[string, (roleId: number) => string, object]>([
  ["reaction settings", roleId => `/roles/${roleId}`, REACTIONS],
  ["plugin settings", roleId => `/${roleId}/settings`, { values: [] }],
])(
  "saving the %s of an admin role needs can_edit_admin",
  async (_, pathOf, body) => {
    expect(await put(pathOf(ADMIN_ROLE), body, ["can_edit"])).toBe(403);
    expect(
      await put(pathOf(ADMIN_ROLE), body, ["can_edit", "can_edit_admin"]),
    ).toBe(200);
    expect(await put(pathOf(MEMBER_ROLE), body, ["can_edit"])).toBe(200);
  },
);
