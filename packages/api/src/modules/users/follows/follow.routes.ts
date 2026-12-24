import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  zodContentFollowBody,
  zodContentFollowState,
} from "@/content/server/follow-routes";
import { followsAnonymouslyByDefault } from "@/content/server/follows";
import { contentFollowAvailability } from "@/content/server/notifications/follow-delivery";
import { core_users } from "@/database/users";
import { userFollowedEvent, userUnfollowedEvent } from "@/events/users";
import {
  followMember,
  MemberFollowLimitError,
  readMemberFollow,
  unfollowMember,
} from "@/lib/member-follows/follows";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@/lib/member-follows/limits";
import { newFollowerNotification } from "@/lib/member-follows/notification";
import { maxFollowingOf } from "@/lib/member-follows/policy";
import { json, jsonBody } from "@/modules/openapi";

import {
  findFollowTarget,
  requireFollowViewer,
  zodFollowError,
  zodFollowUserParams,
} from "./follows.lib";

const followerCountOf = async (c: Context<EnvVitNode>, userId: number) => {
  const [row] = await c
    .get("db")
    .select({ count: core_users.followersCount })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);

  return row?.count ?? 0;
};

export const readMemberFollowRoute = buildRoute({
  route: {
    method: "get",
    path: "/{userId}/follow",
    description:
      "Whether the signed-in member follows another member, how the follow delivers, and the member's follower count",
    request: { params: zodFollowUserParams },
    responses: {
      200: json(zodContentFollowState, "The viewer's follow"),
      401: { description: "Not signed in" },
      404: json(zodFollowError, "Member not found"),
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const { userId } = c.req.valid("param");
    const target = await findFollowTarget(c, userId);
    if (!target) return c.json({ error: "not_found" }, 404);

    const [state, availableDelivery] = await Promise.all([
      readMemberFollow(c.get("db"), {
        followerId: viewer.id,
        followingId: target.id,
      }),
      contentFollowAvailability(c, MEMBER_FOLLOW_CONTEXT_TYPE),
    ]);
    const anonymous = state.following
      ? state.anonymous
      : await followsAnonymouslyByDefault(c, viewer.id);

    return c.json(
      {
        ...state,
        anonymous,
        availableDelivery,
        followerCount: target.followersCount,
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const saveMemberFollowRoute = buildRoute({
  route: {
    method: "put",
    path: "/{userId}/follow",
    description:
      "Follow a member: `{}` with the account follow defaults, or a `delivery` and `anonymous` to save. Refused with 403 `follow_unavailable` for yourself or a member who does not accept followers, and `follow_limit` when your roles allow no more follows",
    request: {
      body: jsonBody(zodContentFollowBody),
      params: zodFollowUserParams,
    },
    responses: {
      200: json(zodContentFollowState, "The viewer's follow"),
      401: { description: "Not signed in" },
      403: json(zodFollowError, "The follow is not allowed"),
      404: json(zodFollowError, "Member not found"),
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const { userId } = c.req.valid("param");
    const { anonymous, delivery } = c.req.valid("json");
    const target = await findFollowTarget(c, userId);
    if (!target) return c.json({ error: "not_found" }, 404);
    if (target.id === viewer.id) {
      return c.json({ error: "follow_unavailable" }, 403);
    }

    const key = { followerId: viewer.id, followingId: target.id };
    const current = await readMemberFollow(c.get("db"), key);
    // A member who turned followers off keeps existing follows, takes no new ones.
    if (!current.following && !target.allowFollowers) {
      return c.json({ error: "follow_unavailable" }, 403);
    }
    const maxFollowing = current.following
      ? null
      : await maxFollowingOf(c, viewer);

    const defaultAnonymous =
      anonymous ?? (await followsAnonymouslyByDefault(c, viewer.id));
    const [result, availableDelivery] = await Promise.all([
      followMember(c.get("db"), key, {
        anonymous,
        defaultAnonymous,
        delivery,
        maxFollowing,
      }).catch((error: unknown) => {
        if (error instanceof MemberFollowLimitError) return null;
        throw error;
      }),
      contentFollowAvailability(c, MEMBER_FOLLOW_CONTEXT_TYPE),
    ]);
    if (!result) return c.json({ error: "follow_limit" }, 403);

    if (result.started) {
      await c.get("events").emit(userFollowedEvent, key);
      // An anonymous follow stays anonymous, to the member followed as well.
      if (!result.state.anonymous) {
        // Once a UTC day for each pair, however often they unfollow and return.
        const day = new Date().toISOString().slice(0, 10);
        await c.get("notifications").publish({
          actorId: viewer.id,
          data: { followerId: viewer.id, followerNameCode: viewer.nameCode },
          idempotencyKey: `new_follower:${viewer.id}:${target.id}:${day}`,
          recipients: [target.id],
          type: newFollowerNotification,
        });
      }
    }

    return c.json(
      {
        ...result.state,
        availableDelivery,
        // After the write, so the count includes this follow.
        followerCount: await followerCountOf(c, target.id),
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const unfollowMemberRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{userId}/follow",
    description:
      "Stop following a member. Idempotent, and says nothing about whether the member exists",
    request: { params: zodFollowUserParams },
    responses: {
      204: { description: "Not following" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const { userId } = c.req.valid("param");
    const key = { followerId: viewer.id, followingId: userId };
    if (await unfollowMember(c.get("db"), key)) {
      await c.get("events").emit(userUnfollowedEvent, key);
    }

    return c.body(null, 204, CONTENT_ACCESS_PRIVATE_HEADERS);
  },
});
