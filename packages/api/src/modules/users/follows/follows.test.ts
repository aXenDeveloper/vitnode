import { inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";
import type { MemoryRow } from "@/tests/memory-db";

import { core_users_deletions } from "@/database/account-deletions";
import { core_admin_permissions } from "@/database/admins";
import { core_notification_user_state } from "@/database/notifications";
import { core_roles } from "@/database/roles";
import { core_user_follows } from "@/database/user-follows";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  createSessionWorld,
  type FakeSession,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";

import {
  readMemberFollowRoute,
  saveMemberFollowRoute,
  unfollowMemberRoute,
} from "./follow.routes";
import { memberFollowersRoute, memberFollowingRoute } from "./lists.routes";

const DEVICE = { id: 3, publicId: "laptop" };
const ada = fakeSession(7, DEVICE);
const ben = fakeSession(8, DEVICE);
const cleo = fakeSession(9, DEVICE);

const setup = async ({
  maxFollowing = 5000,
  users = {},
}: {
  maxFollowing?: null | number;
  users?: Record<number, MemoryRow>;
} = {}) => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_roles,
        [
          {
            allowBrowseAnonymously: true,
            forceBrowseAnonymously: false,
            id: 2,
            maxFollowing,
            root: false,
          },
        ],
      ],
      [core_users_secondary_roles, []],
      [core_users_deletions, []],
      [core_notification_user_state, []],
      [core_user_follows, []],
    ],
    sessions: [ada, ben, cleo],
    users: Object.fromEntries(
      [ada, ben, cleo].map(({ userId }) => [
        userId,
        {
          allowFollowers: true,
          followersCount: 0,
          followingCount: 0,
          nameCode: `user-${userId}`,
          showFollows: true,
          ...users[userId],
        },
      ]),
    ),
  });
  // The session world makes everyone staff; Ben and Cleo are plain members.
  await world.db
    .delete(core_admin_permissions)
    .where(inArray(core_admin_permissions.userId, [ben.userId, cleo.userId]));
  const publish = vi.fn(async () =>
    Promise.resolve({ duplicate: false, eventId: 1 }),
  );
  world.app.use("*", async (c, next) => {
    c.set("notifications", {
      publish,
    } as unknown as EnvVariablesVitNode["notifications"]);
    await next();
  });
  for (const route of [
    readMemberFollowRoute,
    saveMemberFollowRoute,
    unfollowMemberRoute,
    memberFollowersRoute,
    memberFollowingRoute,
  ]) {
    world.app.openapi(route.route, route.handler);
  }

  const request = async (
    path: string,
    as: FakeSession | null,
    method = "GET",
  ) =>
    await world.app.request(path, {
      ...(method === "PUT" ? { body: "{}" } : {}),
      headers: {
        "content-type": "application/json",
        ...(as ? { cookie: sessionCookies(as, "user") } : {}),
      },
      method,
    });

  const countsOf = (userId: number) => {
    const row = world.rows(core_users).find(user => user.id === userId);

    return {
      followers: row?.followersCount,
      following: row?.followingCount,
    };
  };

  return { ...world, countsOf, publish, request };
};

describe("member follow routes", () => {
  it.each([
    ["PUT", `/${ben.userId}/follow`],
    ["GET", `/${ben.userId}/follow`],
    ["DELETE", `/${ben.userId}/follow`],
  ])("%s %s needs a signed-in member", async (method, path) => {
    const { request } = await setup();

    expect((await request(path, null, method)).status).toBe(401);
  });

  it("refuses following yourself", async () => {
    const { countsOf, request } = await setup();

    const response = await request(`/${ada.userId}/follow`, ada, "PUT");

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "follow_unavailable" });
    expect(countsOf(ada.userId)).toEqual({ followers: 0, following: 0 });
  });

  it("refuses a member who turned followers off", async () => {
    const { countsOf, request } = await setup({
      users: { [ben.userId]: { allowFollowers: false } },
    });

    const response = await request(`/${ben.userId}/follow`, ada, "PUT");

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "follow_unavailable" });
    expect(countsOf(ben.userId)).toEqual({ followers: 0, following: 0 });
  });

  it("refuses a follow past the role's cap", async () => {
    const { request } = await setup({
      maxFollowing: 1,
      users: { [ada.userId]: { followingCount: 1 } },
    });

    const response = await request(`/${ben.userId}/follow`, ada, "PUT");

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "follow_limit" });
  });

  it("counts a follow once and releases it on unfollow", async () => {
    const { countsOf, publish, request } = await setup();

    const first = await request(`/${ben.userId}/follow`, ada, "PUT");
    const again = await request(`/${ben.userId}/follow`, ada, "PUT");

    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({
      followerCount: 1,
      following: true,
    });
    expect(countsOf(ben.userId).followers).toBe(1);
    expect(countsOf(ada.userId).following).toBe(1);
    expect(publish).toHaveBeenCalledTimes(1);

    expect((await request(`/${ben.userId}/follow`, ada, "DELETE")).status).toBe(
      204,
    );
    expect((await request(`/${ben.userId}/follow`, ada, "DELETE")).status).toBe(
      204,
    );
    expect(countsOf(ben.userId).followers).toBe(0);
    expect(countsOf(ada.userId).following).toBe(0);
  });

  it.each(["followers", "following"])(
    "hides /%s of a member who hides them from other members",
    async list => {
      const { request } = await setup({
        users: { [ben.userId]: { showFollows: false } },
      });

      for (const as of [null, cleo]) {
        const response = await request(`/${ben.userId}/${list}`, as);

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "follows_hidden" });
      }
      // The member themself and staff (Ada) still see them.
      expect((await request(`/${ben.userId}/${list}`, ben)).status).toBe(200);
      expect((await request(`/${ben.userId}/${list}`, ada)).status).toBe(200);
    },
  );
});
