import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_profile_field_categories,
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import { core_roles } from "@/database/roles";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import { globalAdminMiddleware } from "@/middlewares/global.middleware";
import { listProfileFieldsAdminRoute } from "@/modules/admin/profile-fields/routes/list.route";
import { definitionOf } from "@/tests/profile-fields";
import {
  createSessionWorld,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import {
  updateUserProfileFieldsAdminRoute,
  userProfileFieldsAdminRoute,
} from "./profile-fields.route";

const LAPTOP = { id: 3, publicId: "laptop" };
const member = fakeSession(7, LAPTOP);
const staff = fakeSession(1, LAPTOP);

const grant = (module: string, permission: string): PermissionsStaffArgs => ({
  module,
  permission,
  plugin: "@vitnode/core",
});

const setup = async (permissions: PermissionsStaffArgs[]) => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_profile_field_categories,
        [
          {
            id: 1,
            label: [{ languageCode: "en", value: "General" }],
            position: 0,
          },
        ],
      ],
      [core_roles, [{ allowEditPersonalInfo: true, id: 2 }]],
      [
        core_profile_fields,
        [
          definitionOf({
            audience: "staff",
            editableBy: "staff",
            id: 4,
            key: "custom.note",
          }),
        ],
      ],
      [
        core_profile_field_values,
        [
          {
            audience: "staff",
            fieldId: 4,
            userId: member.userId,
            value: "VIP",
            version: 1,
          },
        ],
      ],
    ],
    sessions: [member, staff],
  });
  world.app.use("*", async (c, next) => {
    c.get("core").personalInformationFields =
      resolvePersonalInformationFields();
    await next();
  });
  const adminApp = new OpenAPIHono<EnvVitNode>();
  adminApp.use("*", globalAdminMiddleware());
  for (const route of [
    userProfileFieldsAdminRoute,
    updateUserProfileFieldsAdminRoute,
  ]) {
    adminApp.openapi(route.route, route.handler);
  }
  const definitionsApp = new OpenAPIHono<EnvVitNode>();
  definitionsApp.use("*", globalAdminMiddleware());
  definitionsApp.openapi(
    listProfileFieldsAdminRoute.route,
    listProfileFieldsAdminRoute.handler,
  );
  world.app.route("/admin/users", adminApp);
  world.app.route("/admin/profile-fields", definitionsApp);
  await grantStaffPermissions(world.cache, {
    permissions,
    userId: staff.userId,
  });

  const call = async (path: string, init: RequestInit = {}) =>
    (
      await world.app.request(path, {
        ...init,
        headers: {
          "content-type": "application/json",
          cookie: sessionCookies(staff, "admin"),
        },
      })
    ).status;

  return { call };
};

describe("AdminCP profile field permissions", () => {
  it("lets a definition manager manage fields but not read members' answers", async () => {
    const { call } = await setup([
      grant("profile_fields", "can_view"),
      grant("profile_fields", "can_manage"),
      grant("users", "can_view"),
    ]);

    expect(await call("/admin/profile-fields")).toBe(200);
    expect(await call(`/admin/users/${member.userId}/profile-fields`)).toBe(
      403,
    );
  });

  it("lets a reader of answers read them, but not change them or the definitions", async () => {
    const { call } = await setup([
      grant("users", "can_view"),
      grant("users", "can_view_profile_fields"),
    ]);

    expect(await call(`/admin/users/${member.userId}/profile-fields`)).toBe(
      200,
    );
    expect(
      await call(`/admin/users/${member.userId}/profile-fields`, {
        body: JSON.stringify({ revision: "x", values: {} }),
        method: "PATCH",
      }),
    ).toBe(403);
    expect(await call("/admin/profile-fields")).toBe(403);
  });
});
