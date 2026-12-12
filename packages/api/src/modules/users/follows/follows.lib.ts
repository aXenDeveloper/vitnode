import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_users } from "@/database/users";
import { findOpenAccountDeletion } from "@/lib/account-deletion/requests";
import { getStaffFlags } from "@/lib/check-staff-permission";

/** `userId` in the path of every member follow route. */
export const zodFollowUserParams = z.object({
  userId: z.coerce.number().int().positive().openapi({ example: 87 }),
});

/**
 * A member follow route's refusal, a code the UI maps to its text:
 * `follow_unavailable` (the member does not accept followers, or is the
 * viewer), `follow_limit` (the viewer's roles allow no more follows),
 * `follows_hidden` (the member hides their lists) or `not_found`.
 */
export const zodFollowError = z.object({ error: z.string() });

/** A JSON response entry of a follow route's OpenAPI `responses`. */
export const json = <T>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/** The followed member, as the follow routes need them. */
export interface FollowTarget {
  allowFollowers: boolean;
  followersCount: number;
  followingCount: number;
  id: number;
  showFollows: boolean;
}

/** The signed-in member, or a 401. */
export const requireFollowViewer = (c: Context<EnvVitNode>) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401, { message: "Sign in first." });

  return user;
};

/**
 * The member a follow route is about, or `null` when there is none: a missing
 * account, or one waiting to be deleted (except to its owner) - the same rule
 * as the public profile.
 */
export const findFollowTarget = async (
  c: Context<EnvVitNode>,
  userId: number,
): Promise<FollowTarget | null> => {
  const [target] = await c
    .get("db")
    .select({
      allowFollowers: core_users.allowFollowers,
      followersCount: core_users.followersCount,
      followingCount: core_users.followingCount,
      id: core_users.id,
      showFollows: core_users.showFollows,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!target) return null;
  if (
    c.get("user")?.id !== target.id &&
    (await findOpenAccountDeletion(c, target.id))
  ) {
    return null;
  }

  return target;
};

/**
 * Whether the viewer may read a member's follower and following lists: when
 * the member shows them, to the member themself, and to staff.
 */
export const canSeeMemberFollows = async (
  c: Context<EnvVitNode>,
  target: FollowTarget,
): Promise<boolean> => {
  if (target.showFollows) return true;
  const viewer = c.get("user");
  if (!viewer) return false;
  if (viewer.id === target.id) return true;
  const flags = await getStaffFlags(c, viewer);

  return flags.isAdmin || flags.isModerator;
};
