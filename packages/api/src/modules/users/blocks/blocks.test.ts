import { describe, expect, it } from "vitest";

import { core_user_blocks } from "@/database/user-blocks";
import { userBlockedEvent, userUnblockedEvent } from "@/events/user-blocks";
import { STAFF_TYPES } from "@/lib/staff-permission-cache";
import {
  createSessionWorld,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { userBlockIdsRoute } from "./routes/ids.route";
import { removeUserBlockRoute } from "./routes/remove.route";
import { setUserBlockRoute } from "./routes/set.route";

const DEVICE = { id: 1, publicId: "laptop" };
const member = fakeSession(7, DEVICE);
const other = fakeSession(8, DEVICE);
const moderator = fakeSession(9, DEVICE);

const setup = async () => {
  const world = await createSessionWorld({
    extraTables: [[core_user_blocks, []]],
    sessions: [member, other, moderator],
  });
  for (const type of STAFF_TYPES) {
    for (const userId of [member.userId, other.userId]) {
      await grantStaffPermissions(world.cache, {
        permissions: { permissions: [], root: false, staff: false },
        type,
        userId,
      });
    }
  }
  await grantStaffPermissions(world.cache, {
    permissions: [],
    type: "moderator",
    userId: moderator.userId,
  });
  for (const route of [
    userBlockIdsRoute,
    setUserBlockRoute,
    removeUserBlockRoute,
  ]) {
    world.app.openapi(route.route, route.handler);
  }

  const headers = (signedIn: boolean) => ({
    "content-type": "application/json",
    ...(signedIn ? { cookie: sessionCookies(member, "user") } : {}),
  });
  const block = async (userId: number, level: string, signedIn = true) =>
    await world.app.request(`/${userId}`, {
      body: JSON.stringify({ level }),
      headers: headers(signedIn),
      method: "PUT",
    });
  const unblock = async (userId: number) =>
    await world.app.request(`/${userId}`, {
      headers: headers(true),
      method: "DELETE",
    });
  const ids = async () =>
    await (await world.app.request("/ids", { headers: headers(true) })).json();

  return { ...world, block, ids, unblock };
};

describe("PUT /users/blocks/{userId}", () => {
  it("refuses visitors who aren't signed in", async () => {
    const { block } = await setup();

    expect((await block(other.userId, "block", false)).status).toBe(401);
  });

  it.each([
    [member.userId, 400, "cannot_block_self"],
    [moderator.userId, 403, "cannot_block_staff"],
    [404, 404, "not_found"],
  ])("refuses member %i with %i", async (userId, status, error) => {
    const { block, emit, rows } = await setup();

    const response = await block(userId, "ignore");

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(rows(core_user_blocks)).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it("blocks, changes the level and unblocks, refreshing the cached ids", async () => {
    const { block, emit, ids, rows, unblock } = await setup();

    expect((await block(other.userId, "ignore")).status).toBe(200);
    expect(await ids()).toEqual({ blocked: [], ignored: [other.userId] });

    expect((await block(other.userId, "block")).status).toBe(200);
    expect(rows(core_user_blocks)).toEqual([
      expect.objectContaining({ blockedUserId: other.userId, level: "block" }),
    ]);
    expect(await ids()).toEqual({
      blocked: [other.userId],
      ignored: [other.userId],
    });
    expect(emit).toHaveBeenCalledWith(userBlockedEvent, {
      blockedUserId: other.userId,
      level: "block",
      userId: member.userId,
    });

    expect((await unblock(other.userId)).status).toBe(200);
    expect(rows(core_user_blocks)).toHaveLength(0);
    expect(await ids()).toEqual({ blocked: [], ignored: [] });
    expect(emit).toHaveBeenCalledWith(userUnblockedEvent, {
      blockedUserId: other.userId,
      level: "block",
      userId: member.userId,
    });
  });
});
