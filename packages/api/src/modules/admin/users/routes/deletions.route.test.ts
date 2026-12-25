import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { buildModule } from "@/builders";
import { core_users_deletions } from "@/database/account-deletions";
import { core_admin_permissions } from "@/database/admins";
import { core_users_mfa } from "@/database/mfa";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import {
  cancelAccountDeletionAdminRoute,
  retryAccountDeletionAdminRoute,
} from "./deletions.route";

const MEMBER_ROLE = 2;
const EDITOR_ID = 1;
const TARGET_ID = 7;
const ADMIN_ID = 9;

const permission = (name: string): PermissionsStaffArgs => ({
  module: "users",
  permission: name,
  plugin: "@vitnode/core",
});

const CAN_DELETE = permission("can_delete");

const REQUEST = { admin: 1, closed: 2, failed: 3, own: 4 };

const harness = async ({
  permissions = [CAN_DELETE],
  twoFactor = false,
}: { permissions?: PermissionsStaffArgs[]; twoFactor?: boolean } = {}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: EDITOR_ID });
  const users = [EDITOR_ID, TARGET_ID, ADMIN_ID].map(id => ({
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
    [
      core_users_deletions,
      [
        { id: REQUEST.admin, status: "pending", userId: ADMIN_ID },
        { id: REQUEST.closed, status: "completed", userId: TARGET_ID },
        { id: REQUEST.failed, status: "failed", userId: TARGET_ID },
        { id: REQUEST.own, status: "pending", userId: EDITOR_ID },
      ],
    ],
    [
      core_users_mfa,
      twoFactor ? [{ enabledAt: new Date(), userId: EDITOR_ID }] : [],
    ],
  ]);

  const dispatch = vi.fn(async (_task: { name: string }) => Promise.resolve());
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("log", {
      warn: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["log"]);
    c.set("queue", { dispatch } as unknown as Context["var"]["queue"]);
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
      personalData: [],
    } as unknown as Context["var"]["core"]);
    c.set("admin", { user: users[0] } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    c.set("storage", {
      deleteAccountFiles: async () =>
        await Promise.resolve({ deleted: 0, kept: 0 }),
    } as unknown as Context["var"]["storage"]);
    await next();
  });
  app.route(
    "/api/@vitnode/core/admin/users",
    buildModule({
      name: "users",
      routes: [cancelAccountDeletionAdminRoute, retryAccountDeletionAdminRoute],
    }).hono,
  );
  const send = async (method: string, path: string) =>
    await app.request(
      `/api/@vitnode/core/admin/users/account-deletions/${path}`,
      { method },
    );

  return {
    dispatch,
    cancel: async (id: number) => await send("DELETE", String(id)),
    retry: async (id: number) => await send("POST", `${id}/retry`),
    statusOf: (id: number) =>
      memory.rows(core_users_deletions).find(row => row.id === id)?.status,
    userIds: () => memory.rows(core_users).map(({ id }) => id),
  };
};

describe("retrying an account erasure", () => {
  it("queues the analytics refresh, and erases when the queue is down too", async () => {
    const h = await harness();
    h.dispatch.mockRejectedValueOnce(new Error("offline"));

    expect((await h.retry(REQUEST.failed)).status).toBe(200);
    expect(h.dispatch.mock.calls.map(([task]) => task.name)).toEqual([
      "analytics-refresh",
    ]);
    expect(h.userIds()).toEqual([EDITOR_ID, ADMIN_ID]);
  });

  it("erases the account of a failed request", async () => {
    const h = await harness();

    const response = await h.retry(REQUEST.failed);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "completed" });
    expect(h.userIds()).toEqual([EDITOR_ID, ADMIN_ID]);
  });

  it.each([
    ["another admin without can_edit_admin", REQUEST.admin, 403],
    ["the admin's own account", REQUEST.own, 400],
    ["a closed request", REQUEST.closed, 404],
  ])("refuses %s", async (_, id, status) => {
    const h = await harness();
    const before = h.statusOf(id);

    expect((await h.retry(id)).status).toBe(status);

    expect(h.statusOf(id)).toBe(before);
    expect(h.userIds()).toEqual([EDITOR_ID, TARGET_ID, ADMIN_ID]);
  });

  it("asks an admin with two-factor sign-in to confirm it is them", async () => {
    const h = await harness({ twoFactor: true });

    const response = await h.retry(REQUEST.failed);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "IDENTITY_CONFIRMATION_REQUIRED",
    });
    expect(h.statusOf(REQUEST.failed)).toBe("failed");
  });
});

describe("cancelling an account deletion", () => {
  it("closes a failed request as well as a pending one", async () => {
    const h = await harness({
      permissions: [CAN_DELETE, permission("can_edit_admin")],
    });

    for (const id of [REQUEST.failed, REQUEST.admin]) {
      expect((await h.cancel(id)).status).toBe(200);
      expect(h.statusOf(id)).toBe("cancelled");
    }
  });

  it("needs can_edit_admin for another admin", async () => {
    const h = await harness();

    expect((await h.cancel(REQUEST.admin)).status).toBe(403);
    expect(h.statusOf(REQUEST.admin)).toBe("pending");
  });
});
