import type { Context } from "hono";

import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

import { core_admin_permissions, core_admin_sessions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_sessions_known_devices } from "@/database/sessions";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { hashSessionToken } from "@/lib/session-token";
import { TEST_ADMIN_SESSION_POLICY } from "@/tests/admin-session";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import { SessionAdminModel } from "./session-admin";
import { adminSessionCacheKey } from "./session-cache";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = new Date("2026-12-16T08:00:00Z");
const USER = { email: "admin@test.com", id: 7, name: "Admin", roleId: 3 };
const DEVICE = { id: 3, publicId: "device" };

const world = async ({
  lastAuthenticatedAt = T0,
  lastSeen = T0,
  expiresAt = new Date(T0.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs),
}: {
  expiresAt?: Date;
  lastAuthenticatedAt?: Date | null;
  lastSeen?: Date;
} = {}) => {
  const token = await hashSessionToken("token");
  const memory = createMemoryDb([
    [core_users, [USER]],
    [core_users_secondary_roles, []],
    [core_roles, [{ id: 3, root: false }]],
    [
      core_admin_permissions,
      [
        {
          id: 1,
          permissions: [],
          protected: false,
          roleId: null,
          unrestricted: false,
          userId: USER.id,
        },
      ],
    ],
    [core_moderators_permissions, []],
    [core_sessions_known_devices, [DEVICE]],
    [
      core_admin_sessions,
      [
        {
          createdAt: T0,
          deviceId: DEVICE.id,
          expiresAt,
          id: 41,
          lastAuthenticatedAt,
          lastSeen,
          token,
          userId: USER.id,
        },
      ],
    ],
  ]);
  const cache = createTestCache();

  const read = async (extend: boolean) => {
    let session: Awaited<ReturnType<SessionAdminModel["getSession"]>> = null;
    const app = new Hono();
    app.all("*", async c => {
      c.set("core", {
        authorization: {
          ...SESSION_AUTHORIZATION,
          adminCookieExpires: TEST_ADMIN_SESSION_POLICY.idleMs,
          adminSession: TEST_ADMIN_SESSION_POLICY,
        },
      } as unknown as Context["var"]["core"]);
      c.set("db", memory.db as unknown as Context["var"]["db"]);
      c.set("cache", cache);
      c.set("ipAddress", "203.0.113.7");
      session = await new SessionAdminModel(c).getSession({ extend });

      return c.body(null, 204);
    });
    await app.request("https://vitnode.com/api/x", {
      headers: { cookie: "vitnode_auth_admin=token; vitnode_device=device" },
    });

    return session as Awaited<ReturnType<SessionAdminModel["getSession"]>>;
  };
  const row = () =>
    memory.rows(core_admin_sessions)[0] as
      | undefined
      | { expiresAt: Date; lastAuthenticatedAt: Date | null; lastSeen: Date };

  return { cache, memory, read, row, token };
};

afterEach(() => {
  vi.useRealTimers();
});

describe("AdminCP session lifetime", () => {
  it("never outlives eight hours, however busy the administrator is", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();

    let lastLive = T0.getTime();
    for (
      let now = T0.getTime();
      now <= T0.getTime() + 9 * HOUR;
      now += 5 * MINUTE
    ) {
      vi.setSystemTime(now);
      if (await h.read(true)) lastLive = now;
    }

    expect(lastLive).toBeLessThan(T0.getTime() + 8 * HOUR);
    expect(lastLive).toBeGreaterThanOrEqual(
      T0.getTime() + 8 * HOUR - 5 * MINUTE,
    );
    expect(h.row()?.expiresAt.getTime()).toBeLessThanOrEqual(
      T0.getTime() + 8 * HOUR,
    );
  });

  it("ends at the idle deadline, not a millisecond before", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();

    vi.setSystemTime(T0.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs - 1);
    expect(await h.read(false)).not.toBeNull();
    vi.setSystemTime(T0.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs);
    expect(await h.read(false)).toBeNull();
  });

  it("changes nothing on a passive read", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();
    const before = { ...h.row() };

    vi.setSystemTime(T0.getTime() + 10 * MINUTE);
    expect(await h.read(false)).not.toBeNull();

    expect(h.row()).toMatchObject({
      expiresAt: before.expiresAt,
      lastAuthenticatedAt: before.lastAuthenticatedAt,
      lastSeen: before.lastSeen,
    });
  });

  it("never treats activity as a fresh sign-in", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();

    vi.setSystemTime(T0.getTime() + 10 * MINUTE);
    await h.read(true);

    expect(h.row()?.lastAuthenticatedAt).toEqual(T0);
    expect(h.row()?.lastSeen.getTime()).toBe(T0.getTime() + 10 * MINUTE);
  });

  it("brings a row from the old one-hour setting under the new idle timeout", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world({ expiresAt: new Date(T0.getTime() + HOUR) });

    vi.setSystemTime(T0.getTime() + 10 * MINUTE);
    await h.read(true);
    expect(h.row()?.expiresAt.getTime()).toBe(T0.getTime() + 25 * MINUTE);

    vi.setSystemTime(T0.getTime() + 40 * MINUTE);
    expect(await h.read(false)).toBeNull();
  });

  it("ignores a cache entry of the old shape and resolves from the database", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();
    // The pre-cap shape: only `expiresAt` and the user, far in the future.
    await h.cache.setSystem(adminSessionCacheKey(h.token, DEVICE.id), {
      expiresAt: new Date(T0.getTime() + 24 * HOUR),
      user: USER,
    });

    vi.setSystemTime(T0.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs);
    expect(await h.read(false)).toBeNull();
  });

  it("does not bring a session back when it was revoked during the request", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();
    expect(await h.read(false)).not.toBeNull();

    await h.memory.db.delete(core_admin_sessions);
    vi.setSystemTime(T0.getTime() + 10 * MINUTE);

    expect(await h.read(true)).toBeNull();
    expect(h.memory.rows(core_admin_sessions)).toHaveLength(0);
  });

  it("never sends the session past its deadline from a stale cache", async () => {
    vi.useFakeTimers({ now: T0, toFake: ["Date"] });
    const h = await world();
    expect(await h.read(false)).not.toBeNull();

    // The row ends early (shortened by another instance); the cached entry
    // still says otherwise, but the end is recomputed on every read.
    vi.setSystemTime(T0.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs + 1);
    expect(await h.read(true)).toBeNull();
  });
});
