import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_content_access_rules,
  core_content_access_rule_roles,
} from "@/database/content-access";
import { core_content_containers } from "@/database/content-containers";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users_secondary_roles } from "@/database/users";
import { globalAdminMiddleware } from "@/middlewares/global.middleware";
import { ACCESS_PLUGIN_ID, testAccessBoards } from "@/tests/content-access";
import {
  createSessionWorld,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { inspectPermissionsRoute, inspectScopesRoute } from "./inspect.route";

const device = { id: 3, publicId: "laptop" };
const member = fakeSession(7, device);
const staff = fakeSession(1, device);
const grant = (
  module: string,
  permission: string,
  plugin = "@vitnode/core",
): PermissionsStaffArgs => ({ module, permission, plugin });
const view = grant("users", "can_view");
const inspect = grant("users", "can_inspect_permissions");
const boards = grant(
  testAccessBoards.admin.permissionModule,
  "can_view",
  ACCESS_PLUGIN_ID,
);
const family = testAccessBoards.id;

const setup = async (permissions: PermissionsStaffArgs[]) => {
  const world = await createSessionWorld({
    sessions: [staff, member],
    extraTables: [
      [
        core_roles,
        [
          { id: 2, root: false },
          { id: 4, root: false },
        ],
      ],
      [core_users_secondary_roles, [{ userId: 7, roleId: 4 }]],
      [
        core_content_containers,
        [
          { id: 11, parentId: null, definitionId: family, name: "Help" },
          { id: 12, parentId: 11, definitionId: family, name: "Hardware" },
        ],
      ],
      [
        core_content_access_rules,
        [
          { action: "view", family, id: 1, mode: "roles", scopeId: "11" },
          { action: "comment", family, id: 2, mode: "roles", scopeId: "12" },
        ],
      ],
      [core_content_access_rule_roles, [{ roleId: 4, ruleId: 1 }]],
      [
        core_moderators_permissions,
        [
          {
            userId: null,
            roleId: 4,
            unrestricted: false,
            permissions: [
              {
                ...grant("topics", "can_move", ACCESS_PLUGIN_ID),
                scope: { mode: "selected", ids: ["11:tree"], family },
              },
            ],
          },
        ],
      ],
    ],
  });
  world.app.use("*", async (c, next) => {
    c.get("core").contentContainers = [
      { definition: testAccessBoards, pluginId: ACCESS_PLUGIN_ID },
    ];
    c.get("core").permissionStaff = [
      {
        pluginId: ACCESS_PLUGIN_ID,
        admin: {},
        moderator: {
          topics: [{ permission: "can_move", dependsOn: [], scope: family }],
        },
      },
    ];
    await next();
  });
  const app = new OpenAPIHono<EnvVitNode>();
  app.use("*", globalAdminMiddleware());
  app.openapi(inspectPermissionsRoute.route, inspectPermissionsRoute.handler);
  app.openapi(inspectScopesRoute.route, inspectScopesRoute.handler);
  world.app.route("/admin/users", app);
  await grantStaffPermissions(world.cache, {
    permissions,
    userId: staff.userId,
  });
  return async (path: string) =>
    await world.app.request("/admin/users/" + path, {
      headers: { cookie: sessionCookies(staff, "admin") },
    });
};

describe("member permission inspector", () => {
  it("requires both viewing and inspecting members", async () => {
    for (const permissions of [[view], [inspect]]) {
      const call = await setup(permissions);
      expect((await call("7/permissions")).status).toBe(403);
      expect((await call("7/permission-scopes")).status).toBe(403);
    }
  });
  it("keeps unavailable collections and staff grants private", async () => {
    const call = await setup([view, inspect]);
    expect((await call("7/permissions?container=12")).status).toBe(404);
    expect((await call("8/permissions")).status).toBe(404);
    expect(await (await call("7/permission-scopes")).json()).toEqual({
      items: [],
      next: null,
    });
    expect(await (await call("7/permissions")).json()).toMatchObject({
      roles: [2, 4],
      staff: [],
      access: [],
    });
  });
  it("explains inherited role access, denied replies and scoped moderator grants", async () => {
    const call = await setup([
      view,
      inspect,
      boards,
      grant("staff_moderators", "can_edit"),
    ]);
    expect(await (await call("7/permission-scopes")).json()).toMatchObject({
      items: [{ id: 11 }, { id: 12 }],
      next: null,
    });
    const response = await call("7/permissions?container=12");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      access: expect.arrayContaining([
        expect.objectContaining({
          action: "read",
          allowed: true,
          guest: false,
          requirements: expect.arrayContaining([
            expect.objectContaining({
              source: { kind: "scope", scopeId: "11" },
              matched: [4],
            }),
          ]),
        }),
        expect.objectContaining({ action: "comment", allowed: false }),
      ]),
      staff: [
        {
          type: "moderator",
          checks: [
            {
              permission: "can_move",
              allowed: true,
              roles: [4],
              byUser: false,
            },
          ],
        },
      ],
    });
  });
});
