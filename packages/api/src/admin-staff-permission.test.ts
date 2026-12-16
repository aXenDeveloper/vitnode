import { OpenAPIHono, z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { validateAdminRoutePolicies } from "./lib/admin-route-policy";
import { buildModule } from "./lib/module";
import { normalizePermissionStaffModules } from "./lib/permission-staff";
import { buildRoute, findAdminRoutesWithoutStaffPermission } from "./lib/route";
import { newBuildPluginApiCore } from "./plugin";

/**
 * Every AdminCP route that lets any administrator in, reviewed one by one.
 * Adding to this list is a deliberate broad grant; each one has a test that a
 * zero-permission administrator can use it.
 */
const SESSION_ROUTES = [
  "GET /@vitnode/core/admin/ai/assist/available",
  "GET /@vitnode/core/admin/session",
  "POST /@vitnode/core/admin/reauth/passkey/options",
  "POST /@vitnode/core/admin/reauth/passkey/verify",
  "POST /@vitnode/core/admin/reauth/password",
];

const ok = {
  200: {
    content: { "application/json": { schema: z.object({}) } },
    description: "OK",
  },
};

describe("findAdminRoutesWithoutStaffPermission", () => {
  it("reports an admin route only when it has no staff permission", () => {
    const guarded = buildRoute({
      pluginId: "@vitnode/core",
      adminStaffPermission: coreStaffPermissions.admin.users.canView,
      route: { method: "get", path: "/guarded", responses: ok },
      handler: c => c.json({}, 200),
    });
    const open = buildRoute({
      pluginId: "@vitnode/core",
      route: { method: "get", path: "/open", responses: ok },
      handler: c => c.json({}, 200),
    });
    const app = new OpenAPIHono();
    app.route(
      "/admin",
      buildModule({
        pluginId: "@vitnode/core",
        name: "admin",
        routes: [guarded, open],
      }).hono,
    );
    app.route(
      "/public",
      buildModule({ pluginId: "@vitnode/core", name: "public", routes: [open] })
        .hono,
    );

    expect(findAdminRoutesWithoutStaffPermission(app)).toEqual([
      "GET /admin/open",
    ]);
  });
});

describe("core admin routes", () => {
  const core = validateAdminRoutePolicies(
    newBuildPluginApiCore.hono.routes.map(route => ({
      ...route,
      path: `/@vitnode/core${route.path}`,
    })),
    {
      catalog: [
        {
          admin: normalizePermissionStaffModules(
            newBuildPluginApiCore.permissionStaff?.admin,
          ),
          moderator: normalizePermissionStaffModules(
            newBuildPluginApiCore.permissionStaff?.moderator,
          ),
          pluginId: "@vitnode/core",
        },
      ],
    },
  );

  it("all declare a valid AdminCP policy, with no exceptions", () => {
    expect(core.issues).toEqual([]);
  });

  it("grant every administrator only the reviewed session routes", () => {
    expect(
      core.policies
        .filter(({ policy }) => policy.kind === "session")
        .map(({ label }) => label),
    ).toEqual(SESSION_ROUTES);
  });

  it("have no root-only routes yet", () => {
    expect(
      core.policies.filter(({ policy }) => policy.kind === "root"),
    ).toEqual([]);
  });
});
