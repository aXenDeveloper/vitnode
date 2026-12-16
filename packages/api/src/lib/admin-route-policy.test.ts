import { OpenAPIHono, z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import {
  AdminRoutePolicyError,
  validateAdminRoutePolicies,
} from "./admin-route-policy";
import { assertAdminRoutePolicies } from "./admin-route-policy-startup";
import { coreStaffPermissions } from "./core-staff-permissions";
import { buildModule } from "./module";
import { buildRoute } from "./route";
import { defineStaffPermissions } from "./staff-permissions";

const ok = {
  200: {
    content: { "application/json": { schema: z.object({}) } },
    description: "OK",
  },
};

const PLUGIN = "@vitnode/example";
const staff = defineStaffPermissions(
  { id: PLUGIN },
  { admin: { notes: ["can_view"] } },
);

const route = (
  path: string,
  options: Record<string, unknown> = {},
  method: "get" | "post" = "get",
) =>
  buildRoute({
    ...options,
    handler: c => c.json({}, 200),
    pluginId: PLUGIN,
    route: { method, path, responses: ok },
  });

const plugin = (
  modules: ReturnType<typeof buildModule>[],
  extra: (hono: OpenAPIHono) => void = () => {},
) => {
  const hono = new OpenAPIHono();
  for (const module of modules) hono.route(`/${module.name}`, module.hono);
  extra(hono);

  return { hono, permissionStaff: staff.config, pluginId: PLUGIN };
};

const problems = (example: ReturnType<typeof plugin>, withCatalog = true) =>
  validateAdminRoutePolicies(
    example.hono.routes.map(entry => ({
      ...entry,
      path: `/${PLUGIN}${entry.path}`,
    })),
    withCatalog
      ? {
          catalog: [
            {
              admin: { notes: [{ dependsOn: [], permission: "can_view" }] },
              moderator: {},
              pluginId: PLUGIN,
            },
          ],
        }
      : {},
  ).issues.map(issue => `${issue.problem} ${issue.label}`);

const admin = (
  routes: ReturnType<typeof route>[],
  modules: ReturnType<typeof buildModule>[] = [],
) => buildModule({ modules, name: "admin", pluginId: PLUGIN, routes });

describe("validateAdminRoutePolicies", () => {
  it("accepts every policy kind on nested admin modules", () => {
    const nested = buildModule({
      name: "notes",
      pluginId: PLUGIN,
      routes: [
        route("/", { adminStaffPermission: staff.admin.notes.canView }),
        route("/root", { adminAccess: { kind: "root" } }),
        route("/me", {
          adminAccess: { kind: "session", reason: "Your own notes" },
        }),
        route("/{id}", {
          adminAccess: {
            authorize: () => true,
            id: "notes.one",
            kind: "custom",
          },
        }),
      ],
    });

    expect(problems(plugin([admin([], [nested])]))).toEqual([]);
  });

  it("reports an admin route with no policy, by its mounted path", () => {
    const nested = buildModule({
      name: "notes",
      pluginId: PLUGIN,
      routes: [route("/open")],
    });

    expect(problems(plugin([admin([], [nested])]))).toEqual([
      `undeclared GET /${PLUGIN}/admin/notes/open`,
    ]);
  });

  it("reports a raw handler, alone or next to a guarded route", () => {
    const example = plugin(
      [
        admin([
          route("/notes", { adminStaffPermission: staff.admin.notes.canView }),
        ]),
      ],
      hono => {
        hono.get("/admin/notes", c => c.json({ leaked: true }));
        hono.get("/admin/raw", c => c.json({ leaked: true }));
      },
    );

    expect(problems(example)).toEqual([
      `unguarded_registration GET /${PLUGIN}/admin/notes`,
      `undeclared GET /${PLUGIN}/admin/raw`,
    ]);
  });

  it("reports the same route registered twice", () => {
    const guarded = route("/notes", {
      adminStaffPermission: staff.admin.notes.canView,
    });

    expect(problems(plugin([admin([guarded, guarded])]))).toEqual([
      `duplicate GET /${PLUGIN}/admin/notes`,
    ]);
  });

  it("reports an AdminCP policy outside the admin tree", () => {
    const publicModule = buildModule({
      name: "public",
      pluginId: PLUGIN,
      routes: [route("/x", { adminAccess: { kind: "root" } })],
    });

    expect(problems(plugin([publicModule]))).toEqual([
      `outside_admin GET /${PLUGIN}/public/x`,
    ]);
  });

  it("reports a moderator guard under /admin/", () => {
    const moderated = route("/notes", {
      adminStaffPermission: staff.admin.notes.canView,
      moderatorStaffPermission: coreStaffPermissions.moderator.users.canEdit,
    });

    expect(problems(plugin([admin([moderated])]))).toEqual([
      `moderator_guard GET /${PLUGIN}/admin/notes`,
    ]);
  });

  it("reports a permission no installed plugin declares, only with the catalog", () => {
    const foreign = route("/users", {
      adminStaffPermission: coreStaffPermissions.admin.users.canView,
    });
    const example = plugin([admin([foreign])]);

    expect(problems(example)).toEqual([
      `unknown_permission GET /${PLUGIN}/admin/users`,
    ]);
    expect(problems(example, false)).toEqual([]);
  });

  it("does not treat a public route with a dynamic segment as an AdminCP route", () => {
    const topics = buildModule({
      name: "topics",
      pluginId: PLUGIN,
      routes: [route("/{slug}")],
    });

    expect(problems(plugin([topics]))).toEqual([]);
  });
});

describe("assertAdminRoutePolicies", () => {
  it("refuses to start with an undeclared route, naming it and the fix", () => {
    const nested = buildModule({
      name: "notes",
      pluginId: PLUGIN,
      routes: [route("/open", {}, "post")],
    });

    expect(() =>
      assertAdminRoutePolicies([plugin([admin([], [nested])])]),
    ).toThrow(AdminRoutePolicyError);
    expect(() =>
      assertAdminRoutePolicies([plugin([admin([], [nested])])]),
    ).toThrow(
      /POST \/@vitnode\/example\/admin\/notes\/open: declares no AdminCP policy; add adminStaffPermission/,
    );
  });

  it("starts with every route declared", () => {
    const guarded = route("/notes", {
      adminStaffPermission: staff.admin.notes.canView,
    });

    expect(() =>
      assertAdminRoutePolicies([plugin([admin([guarded])])]),
    ).not.toThrow();
  });
});
