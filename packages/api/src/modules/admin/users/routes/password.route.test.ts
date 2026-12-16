import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_admin_sessions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import {
  userPasswordUpdatedEvent,
  userSessionsRevokedEvent,
} from "@/events/users";
import { PasswordModel } from "@/models/password";
import { adminSessionCacheKey, sessionCacheKey } from "@/models/session-cache";
import {
  adminSessionRows,
  STALE_ADMIN_SESSION,
  useRecentAdminSession,
} from "@/tests/admin-session";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { setPasswordUserAdminRoute } from "./password.route";

const EDITOR = { email: "editor@example.com", id: 1, roleId: 2 };
const TARGET_ID = 7;
const OTHER_ID = 8;
const OLD_HASH = "old-salt:old-key";
const NEW_PASSWORD = "Sup3rSecret!";

const permission = (name: string): PermissionsStaffArgs => ({
  module: "users",
  permission: name,
  plugin: "@vitnode/core",
});

const CAN_EDIT = permission("can_edit");

const session = (id: number, userId: number, deviceId: number) => ({
  deviceId,
  expiresAt: new Date(),
  id,
  token: `token-${id}`,
  userId,
});

const harness = async ({
  editor,
  passwordEnabled = true,
  targetIsModerator = false,
}: {
  editor: PermissionsStaffArgs[];
  passwordEnabled?: boolean;
  targetIsModerator?: boolean;
}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: editor,
    userId: EDITOR.id,
  });

  const memory = createMemoryDb([
    [
      core_users,
      [
        EDITOR,
        { id: TARGET_ID, password: OLD_HASH, roleId: 3 },
        { id: OTHER_ID, password: OLD_HASH, roleId: 3 },
      ],
    ],
    [
      core_sessions,
      [
        session(1, TARGET_ID, 10),
        session(2, TARGET_ID, 11),
        session(3, OTHER_ID, 12),
      ],
    ],
    [
      core_admin_sessions,
      [session(4, TARGET_ID, 10), ...adminSessionRows(EDITOR.id)],
    ],
    [
      core_moderators_permissions,
      targetIsModerator
        ? [
            {
              permissions: [],
              roleId: null,
              unrestricted: false,
              userId: TARGET_ID,
            },
          ]
        : [],
    ],
  ]);

  await Promise.all([
    cache.setSystem(sessionCacheKey("token-1", 10), { id: TARGET_ID }),
    cache.setSystem(adminSessionCacheKey("token-4", 10), { id: TARGET_ID }),
  ]);

  const emit = vi.fn(async () => Promise.resolve(undefined));
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: EDITOR } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("core", {
      authorization: { password: { enabled: passwordEnabled } },
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    useRecentAdminSession(c);
    await next();
  });
  app.openapi(
    setPasswordUserAdminRoute.route,
    setPasswordUserAdminRoute.handler,
  );

  const put = async (
    userId: number | string,
    password: string,
    headers: Record<string, string> = {},
  ) =>
    await app.request(`/${userId}/password`, {
      body: JSON.stringify({ password }),
      headers: { "content-type": "application/json", ...headers },
      method: "PUT",
    });

  const storedHash = (userId: number) =>
    memory.rows(core_users).find(row => row.id === userId)?.password;

  const sessionUserIds = () =>
    memory.rows(core_sessions).map(row => row.userId);

  // The editor's own AdminCP session is not what these tests watch.
  const adminSessionUserIds = () =>
    memory
      .rows(core_admin_sessions)
      .map(row => row.userId)
      .filter(userId => userId !== EDITOR.id);

  return {
    adminSessionUserIds,
    cache,
    emit,
    put,
    sessionUserIds,
    storedHash,
  };
};

describe("PUT /admin/users/{id}/password", () => {
  it("stores a hash that verifies against the new password", async () => {
    const h = await harness({ editor: [CAN_EDIT] });

    const response = await h.put(TARGET_ID, NEW_PASSWORD);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const stored = h.storedHash(TARGET_ID);
    expect(typeof stored).toBe("string");
    expect(stored).not.toBe(NEW_PASSWORD);
    expect(
      await new PasswordModel().verifyPassword(NEW_PASSWORD, String(stored)),
    ).toBe(true);
    expect(h.storedHash(OTHER_ID)).toBe(OLD_HASH);
  });

  it("signs the member out of every device and drops their cached sessions", async () => {
    const h = await harness({ editor: [CAN_EDIT] });

    await h.put(TARGET_ID, NEW_PASSWORD);

    expect(h.sessionUserIds()).toEqual([OTHER_ID]);
    expect(h.adminSessionUserIds()).toEqual([]);
    expect(await h.cache.getSystem(sessionCacheKey("token-1", 10))).toBeNull();
    expect(
      await h.cache.getSystem(adminSessionCacheKey("token-4", 10)),
    ).toBeNull();
  });

  it("emits the password change and the sign-out of every device", async () => {
    const h = await harness({ editor: [CAN_EDIT] });

    await h.put(TARGET_ID, NEW_PASSWORD);

    expect(h.emit).toHaveBeenCalledWith(userPasswordUpdatedEvent, {
      userId: TARGET_ID,
    });
    expect(h.emit).toHaveBeenCalledWith(userSessionsRevokedEvent, {
      deviceId: null,
      sessions: 3,
      userId: TARGET_ID,
    });
  });

  it("refuses while password sign-in is disabled and changes nothing", async () => {
    const h = await harness({ editor: [CAN_EDIT], passwordEnabled: false });

    const response = await h.put(TARGET_ID, NEW_PASSWORD);

    expect(response.status).toBe(403);
    expect(h.storedHash(TARGET_ID)).toBe(OLD_HASH);
    expect(h.sessionUserIds()).toHaveLength(3);
    expect(h.adminSessionUserIds()).toEqual([TARGET_ID]);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it("refuses an editor without users:can_edit", async () => {
    const h = await harness({ editor: [permission("can_view")] });

    const response = await h.put(TARGET_ID, NEW_PASSWORD);

    expect(response.status).toBe(403);
    expect(h.storedHash(TARGET_ID)).toBe(OLD_HASH);
    expect(h.sessionUserIds()).toHaveLength(3);
  });

  it("refuses a staff target without users:can_edit_admin", async () => {
    const h = await harness({ editor: [CAN_EDIT], targetIsModerator: true });

    const response = await h.put(TARGET_ID, NEW_PASSWORD);

    expect(response.status).toBe(403);
    expect(h.storedHash(TARGET_ID)).toBe(OLD_HASH);
  });

  it.each([404, "not-a-number"])(
    "answers 404 for the unknown user %s",
    async userId => {
      const h = await harness({ editor: [CAN_EDIT] });

      const response = await h.put(userId, NEW_PASSWORD);

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "User not found" });
    },
  );

  it("refuses a password shorter than eight characters", async () => {
    const h = await harness({ editor: [CAN_EDIT] });

    const response = await h.put(TARGET_ID, "short");

    expect(response.status).toBe(400);
    expect(h.storedHash(TARGET_ID)).toBe(OLD_HASH);
  });
});

describe("PUT /admin/users/{id}/password - recent confirmation", () => {
  it("asks first, and changes, revokes and emits nothing", async () => {
    const h = await harness({ editor: [CAN_EDIT] });

    const response = await h.put(TARGET_ID, NEW_PASSWORD, STALE_ADMIN_SESSION);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "ADMIN_REAUTH_REQUIRED",
    });
    expect(h.storedHash(TARGET_ID)).toBe(OLD_HASH);
    expect(h.sessionUserIds()).toContain(TARGET_ID);
    expect(h.emit).not.toHaveBeenCalled();
  });
});
