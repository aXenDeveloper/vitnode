import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { buildModule } from "@/builders";
import { core_user_account_holds } from "@/database/account-holds";
import { core_admin_permissions } from "@/database/admins";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import {
  listUserHoldsAdminRoute,
  placeUserHoldAdminRoute,
  releaseUserHoldAdminRoute,
} from "./holds.route";

const MEMBER_ROLE = 2;
const EDITOR_ID = 1;
const TARGET_ID = 7;
const OTHER_ID = 8;
const ADMIN_ID = 9;

const permission = (name: string): PermissionsStaffArgs => ({
  module: "users",
  permission: name,
  plugin: "@vitnode/core",
});

const CAN_MANAGE = permission("can_manage_holds");

const harness = async (permissions = [CAN_MANAGE]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: EDITOR_ID });
  const users = [EDITOR_ID, TARGET_ID, OTHER_ID, ADMIN_ID].map(id => ({
    authRevision: 0,
    email: `${id}@example.com`,
    id,
    name: `user-${id}`,
    roleId: MEMBER_ROLE,
  }));
  const memory = createMemoryDb([
    [core_users, users],
    [core_roles, [{ id: MEMBER_ROLE, root: false }]],
    [
      core_admin_permissions,
      [
        {
          permissions: [],
          roleId: null,
          unrestricted: false,
          userId: ADMIN_ID,
        },
      ],
    ],
  ]);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
    } as unknown as Context["var"]["core"]);
    c.set("admin", { user: users[0] } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve(undefined)),
    } as unknown as Context["var"]["events"]);
    await next();
  });
  app.route(
    "/",
    buildModule({
      name: "users",
      routes: [
        listUserHoldsAdminRoute,
        placeUserHoldAdminRoute,
        releaseUserHoldAdminRoute,
      ],
    }).hono,
  );

  const place = async (userId: number, body: object = { reason: "security" }) =>
    await app.request(`/${userId}/holds`, {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  return {
    place,
    holds: () => memory.rows(core_user_account_holds),
    list: async (userId: number) => await app.request(`/${userId}/holds`),
    release: async (userId: number, holdId: number) =>
      await app.request(`/${userId}/holds/${holdId}/release`, {
        method: "POST",
      }),
  };
};

describe("an admin who may manage holds", () => {
  it("places, sees and releases one", async () => {
    const h = await harness();

    const placed = await h.place(TARGET_ID, {
      note: " checking ",
      reason: "identity_review",
    });
    expect(placed.status).toBe(201);
    const { active } = (await placed.json()) as { active: { id: number }[] };
    expect(active).toEqual([
      expect.objectContaining({
        note: "checking",
        placedBy: {
          source: "staff",
          user: { id: EDITOR_ID, name: `user-${EDITOR_ID}` },
        },
        reason: "identity_review",
      }),
    ]);

    const id = active[0]?.id ?? 0;
    expect((await h.release(OTHER_ID, id)).status).toBe(404);
    expect((await h.release(TARGET_ID, id)).status).toBe(200);
    expect(await (await h.list(TARGET_ID)).json()).toMatchObject({
      active: [],
      history: [{ id }],
    });
  });

  it.each<[string, number, number, object, unknown]>([
    ["their own account", EDITOR_ID, 400, {}, { error: "self" }],
    [
      "an end date for a review",
      TARGET_ID,
      400,
      { expiresAt: "2999-01-01T00:00:00.000Z", reason: "identity_review" },
      { error: "invalid_expiry" },
    ],
    ["an unknown user", 404, 404, {}, { error: "User not found" }],
  ])("cannot place one on %s", async (_, userId, status, body, answer) => {
    const h = await harness([CAN_MANAGE, permission("can_edit_admin")]);

    const response = await h.place(userId, { reason: "security", ...body });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(answer);
    expect(h.holds()).toEqual([]);
  });

  it("does not choose who placed it", async () => {
    const h = await harness();

    const response = await h.place(TARGET_ID, {
      actor: { type: "system" },
      reason: "security",
    });

    expect(response.status).toBe(400);
    expect(h.holds()).toEqual([]);
  });

  it("needs can_edit_admin for another admin", async () => {
    const h = await harness();
    expect((await h.place(ADMIN_ID)).status).toBe(403);
    expect((await h.release(ADMIN_ID, 1)).status).toBe(403);

    const allowed = await harness([CAN_MANAGE, permission("can_edit_admin")]);
    expect((await allowed.place(ADMIN_ID)).status).toBe(201);
  });
});

it("refuses every route without can_manage_holds", async () => {
  const h = await harness([permission("can_view"), permission("can_edit")]);

  const responses = await Promise.all([
    h.list(TARGET_ID),
    h.place(TARGET_ID),
    h.release(TARGET_ID, 1),
  ]);

  expect(responses.map(({ status }) => status)).toEqual([403, 403, 403]);
  expect(h.holds()).toEqual([]);
});
