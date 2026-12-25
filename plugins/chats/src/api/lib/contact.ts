import type { Context } from "hono";

import { core_user_follows } from "@vitnode/api/database/user-follows";
import {
  core_users,
  core_users_secondary_roles,
} from "@vitnode/api/database/users";
import { and, eq, inArray, isNull, or } from "drizzle-orm";

import type { ChatsSettings } from "@/contract/settings";

import { roleSettings } from "@/role-settings";

import type { Relations } from "./relations";
import type { Actor, Db } from "./viewer";

import { loadStandings } from "./access";
import { type StartDecision, startDecision } from "./policy";
import { loadRoleValues } from "./role-values";
import { loadPreferences } from "./settings";

/** Everything {@link loadContactDecisions} needs that the caller has read already. */
export interface ContactScope {
  relations: Relations;
  settings: Pick<ChatsSettings, "defaultAudience">;
  viewer: Actor;
}

/** Whose follow the viewer is among `ids`, in each direction. */
const loadFollows = async (
  db: Db,
  viewerId: number,
  ids: readonly number[],
): Promise<{ followsViewer: Set<number>; viewerFollows: Set<number> }> => {
  const rows = await db
    .select({
      follower: core_user_follows.followerId,
      following: core_user_follows.followingId,
    })
    .from(core_user_follows)
    .where(
      and(
        isNull(core_user_follows.unfollowedAt),
        or(
          and(
            eq(core_user_follows.followingId, viewerId),
            inArray(core_user_follows.followerId, [...ids]),
          ),
          and(
            eq(core_user_follows.followerId, viewerId),
            inArray(core_user_follows.followingId, [...ids]),
          ),
        ),
      ),
    );

  return {
    followsViewer: new Set(
      rows.filter(row => row.following === viewerId).map(row => row.follower),
    ),
    viewerFollows: new Set(
      rows.filter(row => row.follower === viewerId).map(row => row.following),
    ),
  };
};

const loadRoleIds = async (db: Db, userId: number): Promise<Set<number>> => {
  const rows = await db
    .select({
      primary: core_users.roleId,
      secondary: core_users_secondary_roles.roleId,
    })
    .from(core_users)
    .leftJoin(
      core_users_secondary_roles,
      eq(core_users_secondary_roles.userId, core_users.id),
    )
    .where(eq(core_users.id, userId));

  return new Set(
    rows
      .flatMap(row => [row.primary, row.secondary])
      .filter(id => id !== null),
  );
};

/**
 * How a first message from the viewer to each of `ids` would go out, by their
 * privacy settings, blocks, accounts and roles as they are now. The same number
 * of queries for one member or for a page of search results.
 */
export const loadContactDecisions = async (
  c: Context,
  db: Db,
  { relations, settings, viewer }: ContactScope,
  ids: readonly number[],
): Promise<Map<number, StartDecision>> => {
  const others = [...new Set(ids)].filter(id => id !== viewer.id);
  if (others.length === 0) return new Map();
  const [standings, preferences, canUse, follows, roleIds] = await Promise.all([
    loadStandings(c, db, others),
    loadPreferences(db, settings, [viewer.id, ...others]),
    loadRoleValues(c, db, roleSettings.access.use, others),
    loadFollows(db, viewer.id, others),
    loadRoleIds(db, viewer.id),
  ]);
  const own = preferences.get(viewer.id);

  return new Map(
    others.map(id => {
      const peer = preferences.get(id);
      if (!peer || !own) return [id, "unavailable"];
      const isInAudience = {
        following: follows.followsViewer.has(id),
        members: true,
        mutual:
          follows.followsViewer.has(id) && follows.viewerFollows.has(id),
        nobody: false,
        roles: peer.audienceRoleIds.some(role => roleIds.has(role)),
      }[peer.audience];

      return [
        id,
        startDecision({
          audience: peer.audience,
          isBlocked: relations.blocked.has(id),
          isInAudience,
          isPeerReachable:
            standings.get(id) !== "gone" && canUse.get(id) === true,
          peerAllowsDirect: peer.allowDirect,
          peerAllowsRequests: peer.allowRequests,
          viewerAllowsDirect: own.allowDirect,
        }),
      ];
    }),
  );
};
