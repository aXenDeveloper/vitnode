import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { core_audit_logs } from "@/database/audit";
import {
  core_profile_field_categories,
  core_profile_fields,
} from "@/database/profile-fields";
import { core_roles } from "@/database/roles";
import { PROFILE_FIELD_LIMITS } from "@/lib/profile-fields/contract";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { createProfileFieldAdminRoute } from "./create.route";

const CALLER = { id: 1, name: "Staff", roleId: 3 };
const CAN_MANAGE = {
  module: "profile_fields",
  permission: "can_manage",
  plugin: "@vitnode/core",
};
const label = [{ languageCode: "en", value: "Site" }];

const harness = async ({
  fields = 0,
  permissions = [CAN_MANAGE],
}: {
  /** Custom fields the site has already. */
  fields?: number;
  permissions?: (typeof CAN_MANAGE)[];
} = {}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: CALLER.id });
  const memory = createMemoryDb([
    [core_roles, [{ id: 2 }, { id: 3 }]],
    [core_profile_field_categories, [{ id: 1, label, position: 0 }]],
    [
      core_profile_fields,
      ["firstName", "lastName"]
        .concat(Array.from({ length: fields }, (_, i) => `custom.field_${i}`))
        .map((key, position) => ({
          categoryId: 1,
          id: position + 1,
          key,
          position,
        })),
    ],
  ]);
  const emit = vi.fn(async () => await Promise.resolve());

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: CALLER } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    await next();
  });
  app.openapi(
    createProfileFieldAdminRoute.route,
    createProfileFieldAdminRoute.handler,
  );

  return {
    create: async (field: object = {}) =>
      await app.request("/create", {
        body: JSON.stringify({ key: "site", label, type: "url", ...field }),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    emit,
    memory,
  };
};

// The insert is shared with `insertImportedProfileField`, which is stricter.
describe("POST /admin/profile-fields/create", () => {
  it("adds a field from three keys, and says who did it", async () => {
    const { create, emit, memory } = await harness();

    expect((await create()).status).toBe(201);

    expect(memory.rows(core_profile_fields).at(-1)).toMatchObject({
      categoryId: 1,
      key: "custom.site",
      position: 2,
      roleIds: [],
      status: "active",
    });
    expect(memory.rows(core_audit_logs)).toMatchObject([
      {
        action: "profile_field.created",
        actorId: CALLER.id,
        actorType: "staff",
        area: "admin",
        targetLabel: "custom.site",
      },
    ]);
    expect(emit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "profile_field.created" }),
      expect.objectContaining({ fieldId: 3 }),
    );
  });

  it.each([
    ["key_taken", { key: "field_0" }, 1],
    ["category_missing", { categoryId: 9 }, 0],
    ["limit_reached", {}, PROFILE_FIELD_LIMITS.maxFields],
  ])("answers 409 %s and writes nothing", async (error, field, fields) => {
    const { create, emit, memory } = await harness({ fields });

    const response = await create(field);

    expect([response.status, await response.json()]).toEqual([409, { error }]);
    expect(memory.rows(core_profile_fields)).toHaveLength(fields + 2);
    expect(memory.rows(core_audit_logs)).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });

  it("answers 403 without the permission", async () => {
    const { create, memory } = await harness({ permissions: [] });

    expect((await create()).status).toBe(403);
    expect(memory.rows(core_profile_fields)).toHaveLength(2);
  });
});
