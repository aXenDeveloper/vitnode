import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import { core_admin_sessions } from "@/database/admins";
import { core_mfa_challenges } from "@/database/mfa";
import { core_users_passkey_challenges } from "@/database/passkeys";
import { core_sessions } from "@/database/sessions";
import { core_users_forgot_password } from "@/database/users";
import { ForgotPasswordTokenModel } from "@/models/password";
import { changePasswordRoute } from "@/modules/users/routes/change-password.route";
import { createTestCache } from "@/tests/cache";
import { probeDb } from "@/tests/db-probe";
import { createMemoryDb } from "@/tests/memory-db";
import { createSessionWorld, fakeSession } from "@/tests/sessions";

import { adminSessionCacheKey, sessionCacheKey } from "./session-cache";
import {
  invalidateSessionCacheForUser,
  invalidateSessionCacheForUsers,
} from "./session-revoke";

const LAPTOP = { id: 3, publicId: "laptop" };
const PHONE = { id: 4, publicId: "phone" };

const onLaptop = fakeSession(7, LAPTOP);
const onPhone = fakeSession(7, PHONE);
const someoneElse = fakeSession(8, LAPTOP);
const everyone = [onLaptop, onPhone, someoneElse];

const RESET_TOKEN = "reset-token";

const setup = async () => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_mfa_challenges,
        [
          { id: 1, userId: 7 },
          { id: 2, userId: 8 },
        ],
      ],
      [
        core_users_passkey_challenges,
        [
          { id: 1, userId: 7 },
          { id: 2, userId: 8 },
        ],
      ],
      [
        core_users_forgot_password,
        [
          {
            expiresAt: new Date(Date.now() + 1000 * 60 * 10),
            id: 1,
            token: new ForgotPasswordTokenModel().hashResetToken(RESET_TOKEN),
            userId: 7,
          },
        ],
      ],
    ],
    sessions: everyone,
  });
  world.app.openapi(changePasswordRoute.route, changePasswordRoute.handler);
  world.app.post("/invalidate/:userId", async c => {
    await invalidateSessionCacheForUser(c, Number(c.req.param("userId")));

    return c.body(null, 204);
  });

  for (const session of everyone) {
    expect(await world.probe(session)).toEqual({ admin: 200, user: 200 });
  }

  return world;
};

describe("completing a password reset", () => {
  const resetPassword = async (world: Awaited<ReturnType<typeof setup>>) =>
    await world.app.request("/change-password", {
      body: JSON.stringify({
        password: "oakwaves",
        token: RESET_TOKEN,
        userId: 7,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  it("consumes a reset link once and clears only this member's pending challenges", async () => {
    const world = await setup();
    const results = await Promise.all([
      resetPassword(world),
      resetPassword(world),
    ]);
    expect(
      results.map(response => response.status).sort((a, b) => a - b),
    ).toEqual([201, 400]);
    expect(world.rows(core_users_forgot_password)).toHaveLength(0);
    for (const table of [core_mfa_challenges, core_users_passkey_challenges]) {
      expect(world.rows(table).map(row => row.userId)).toEqual([8]);
    }
  });

  it("ends every user and AdminCP session the user has, on every device", async () => {
    const world = await setup();

    const response = await resetPassword(world);

    expect(response.status).toBe(201);
    for (const session of [onLaptop, onPhone]) {
      expect(world.rowsFor(session)).toEqual({ admin: 0, user: 0 });
      expect(await world.isCached(session)).toEqual({
        admin: false,
        user: false,
      });
      expect(await world.probe(session)).toEqual({ admin: 401, user: 401 });
    }
  });

  it("leaves other users signed in", async () => {
    const world = await setup();

    await resetPassword(world);

    expect(world.rowsFor(someoneElse)).toEqual({ admin: 1, user: 1 });
    expect(await world.probe(someoneElse)).toEqual({ admin: 200, user: 200 });
  });
});

describe("invalidateSessionCacheForUser", () => {
  it("drops both cached session kinds and keeps the sessions", async () => {
    const world = await setup();

    await world.app.request("/invalidate/7", { method: "POST" });

    for (const session of [onLaptop, onPhone]) {
      expect(await world.isCached(session)).toEqual({
        admin: false,
        user: false,
      });
      expect(world.rowsFor(session)).toEqual({ admin: 1, user: 1 });
      expect(await world.probe(session)).toEqual({ admin: 200, user: 200 });
    }
    expect(await world.isCached(someoneElse)).toEqual({
      admin: true,
      user: true,
    });
  });
});

describe("invalidateSessionCacheForUsers", () => {
  const MEMBERS = 1200;

  const world = async () => {
    const rows = Array.from({ length: MEMBERS }, (_, index) => ({
      deviceId: 1,
      token: `token-${index + 1}`,
      userId: index + 1,
    }));
    const cache = createTestCache();
    for (const { deviceId, token } of rows) {
      await cache.setSystem(sessionCacheKey(token, deviceId), { token });
      await cache.setSystem(adminSessionCacheKey(token, deviceId), { token });
    }
    const memory = createMemoryDb([
      [core_sessions, rows],
      [core_admin_sessions, rows],
    ]);
    const probe = probeDb(memory.db);
    const values = { cache, db: probe.db };

    return {
      cachedUsers: async () => {
        const cached: number[] = [];
        for (const { deviceId, token, userId } of rows) {
          const kinds = [
            await cache.getSystem(sessionCacheKey(token, deviceId)),
            await cache.getSystem(adminSessionCacheKey(token, deviceId)),
          ].filter(value => value !== null);
          // Both kinds go together.
          expect([0, 2]).toContain(kinds.length);
          if (kinds.length > 0) cached.push(userId);
        }

        return cached;
      },
      counts: probe.counts,
      invalidate: async (userIds: number[]) => {
        await invalidateSessionCacheForUsers(
          {
            get: (key: keyof typeof values) => values[key],
          } as unknown as Context,
          userIds,
        );
      },
      sessions: () => memory.rows(core_sessions).length,
    };
  };

  it.each([
    ["nobody", [], 0],
    ["one member", [7], 2],
    ["the same member twice", [7, 7], 2],
    ["a full page", Array.from({ length: 500 }, (_, index) => index + 1), 2],
    ["three pages", Array.from({ length: 1199 }, (_, index) => index + 1), 6],
  ])("reads %s two queries at a time per 500", async (_, userIds, queries) => {
    const h = await world();

    await h.invalidate(userIds);

    expect(h.counts.queries).toBe(queries);
    const dropped = new Set<number>(userIds);
    expect(await h.cachedUsers()).toEqual(
      Array.from({ length: MEMBERS }, (__, index) => index + 1).filter(
        id => !dropped.has(id),
      ),
    );
    expect(h.sessions()).toBe(MEMBERS);
  });
});
