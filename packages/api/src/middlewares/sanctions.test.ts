import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { core_user_account_holds } from "@/database/account-holds";
import { core_roles } from "@/database/roles";
import { core_users_secondary_roles } from "@/database/users";
import { core_moderation_role_sanctions } from "@/database/warnings";
import {
  createSessionWorld,
  fakeSession,
  SESSION_AUTHORIZATION,
  sessionCookies,
} from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { globalAdminMiddleware, globalMiddleware } from "./global.middleware";

const NOW = new Date("2026-12-01T12:00:00.000Z");
/** Shorter than the fake sessions last. */
const WHILE = 10 * 60_000;
const USER = 7;
const SUSPENDED_ROLE = 5;

const session = fakeSession(USER, { id: 1, publicId: "laptop" });

/**
 * The real API middleware over a member with an AdminCP session, whose second
 * role is suspended for a while. The session caches are warm.
 */
const setup = async () => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_roles,
        [
          { id: 2, root: false },
          { id: SUSPENDED_ROLE, root: false },
        ],
      ],
      [core_users_secondary_roles, []],
      [core_user_account_holds, []],
      [
        core_moderation_role_sanctions,
        [
          {
            endsAt: new Date(NOW.getTime() + WHILE),
            id: 1,
            revokedAt: null,
            roleId: SUSPENDED_ROLE,
            startsAt: new Date(NOW.getTime() - WHILE),
            type: "suspension",
          },
        ],
      ],
    ],
    sessions: [session],
    users: { [USER]: { authRevision: 0 } },
  });
  await grantStaffPermissions(world.cache, { permissions: [], userId: USER });
  const db = world.db as unknown as Context["var"]["db"];

  const middleware = globalMiddleware({
    authorization: SESSION_AUTHORIZATION,
    dbProvider: db,
    metadata: { title: "Test" },
    plugins: [],
  } as unknown as Parameters<typeof globalMiddleware>[0]);
  const app = new OpenAPIHono();
  app.use("*", middleware);
  app.get("/me", c =>
    c.json({
      suspended: c.get("suspension")?.userId ?? null,
      user: c.get("user")?.id ?? null,
    }),
  );
  app.use("/admin/*", globalAdminMiddleware());
  app.get("/admin/session", c => c.body(null, 204));

  const as = async () => {
    const [me, admin] = await Promise.all([
      app.request("/me", {
        headers: { cookie: sessionCookies(session, "user") },
      }),
      app.request("/admin/session", {
        headers: { cookie: sessionCookies(session, "admin") },
      }),
    ]);

    return { ...((await me.json()) as object), admin: admin.status };
  };

  return { as, db };
};

const MEMBER = { admin: 204, suspended: null, user: USER };
const SUSPENDED = { admin: 403, suspended: USER, user: null };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

it("follows roles and sanctions on the next request, without a new sign-in", async () => {
  const { as, db } = await setup();
  expect(await as()).toEqual(MEMBER);

  const join = async () => {
    await db
      .insert(core_users_secondary_roles)
      .values({ roleId: SUSPENDED_ROLE, userId: USER });
  };
  await join();
  expect(await as()).toEqual(SUSPENDED);

  await db
    .delete(core_users_secondary_roles)
    .where(eq(core_users_secondary_roles.userId, USER));
  expect(await as()).toEqual(MEMBER);

  await join();
  vi.setSystemTime(NOW.getTime() + WHILE);
  expect(await as()).toEqual(MEMBER);

  await db.update(core_moderation_role_sanctions).set({ endsAt: null });
  expect(await as()).toEqual(SUSPENDED);
  await db
    .update(core_moderation_role_sanctions)
    .set({ revokedAt: new Date() });
  expect(await as()).toEqual(MEMBER);
});

it("puts an account hold first, and releasing it leaves the sanction", async () => {
  const { as, db } = await setup();
  await db
    .insert(core_users_secondary_roles)
    .values({ roleId: SUSPENDED_ROLE, userId: USER });
  await db.insert(core_user_account_holds).values({
    reason: "security",
    source: "system",
    userId: USER,
  });

  expect(await as()).toEqual({ admin: 403, suspended: null, user: null });

  await db.update(core_user_account_holds).set({ releasedAt: new Date() });
  expect(await as()).toEqual(SUSPENDED);
});
