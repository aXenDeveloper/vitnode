import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import { core_admin_sessions } from "@/database/admins";
import { core_push_subscriptions } from "@/database/push-subscriptions";
import { core_sessions } from "@/database/sessions";
import { userSessionsRevokedEvent } from "@/events/users";
import { cacheStore } from "@/lib/cache";
import { forEachSqlBatch } from "@/lib/sql-batches";
import { realtime } from "@/ws/registry";

import { emitPushUnsubscribed } from "./notifications/push-unsubscribed";
import { adminSessionCacheKey, sessionCacheKey } from "./session-cache";
import { UserPresenceModel } from "./user-presence";

export interface SessionScope {
  deviceId?: number;
  userId: number;
}

interface SessionRow {
  deviceId: number;
  token: string;
}

const userSessionsIn = ({ deviceId, userId }: SessionScope) =>
  and(
    eq(core_sessions.userId, userId),
    deviceId === undefined ? undefined : eq(core_sessions.deviceId, deviceId),
  );

const adminSessionsIn = ({ deviceId, userId }: SessionScope) =>
  and(
    eq(core_admin_sessions.userId, userId),
    deviceId === undefined
      ? undefined
      : eq(core_admin_sessions.deviceId, deviceId),
  );

const userSessionColumns = {
  deviceId: core_sessions.deviceId,
  token: core_sessions.token,
};

const adminSessionColumns = {
  deviceId: core_admin_sessions.deviceId,
  token: core_admin_sessions.token,
};

const deleteSessionCacheKeys = async (
  c: Context,
  {
    adminSessions,
    sessions,
  }: { adminSessions: SessionRow[]; sessions: SessionRow[] },
): Promise<void> => {
  const keys = [
    ...sessions.map(({ token, deviceId }) => sessionCacheKey(token, deviceId)),
    ...adminSessions.map(({ token, deviceId }) =>
      adminSessionCacheKey(token, deviceId),
    ),
  ];

  if (keys.length > 0) {
    await cacheStore(c).deleteSystem(keys);
  }
};

/**
 * Drops one user's cached session rows, leaving the sessions themselves alone.
 *
 * Call this whenever something the *cached user object* carries has changed -
 * `roleId`, above all. `resolveStaffPermissions` is handed `c.get("user")`,
 * which is that cached object, and reads the primary role straight off it:
 *
 * ```ts
 * const roleIds = await getUserRoleIds(c, user);   // [user.roleId, ...secondary]
 * ```
 *
 * Expiring the permission cache alone is therefore not enough. Recomputing from
 * a stale `roleId` produces the same answer it just threw away, so somebody
 * demoted out of an administrator role kept its powers until the session cache
 * happened to expire - a minute in which the demotion had visibly been applied
 * and had not taken effect.
 */
export const invalidateSessionCacheForUser = async (
  c: Context,
  userId: number,
): Promise<void> => {
  await invalidateSessionCacheForUsers(c, [userId]);
};

/** {@link invalidateSessionCacheForUser} for many, in two queries per 500. */
export const invalidateSessionCacheForUsers = async (
  c: Context,
  userIds: readonly number[],
): Promise<void> => {
  const db = c.get("db");
  await forEachSqlBatch([...new Set(userIds)], 1, async page => {
    const [sessions, adminSessions] = await Promise.all([
      db
        .select(userSessionColumns)
        .from(core_sessions)
        .where(inArray(core_sessions.userId, page)),
      db
        .select(adminSessionColumns)
        .from(core_admin_sessions)
        .where(inArray(core_admin_sessions.userId, page)),
    ]);

    await deleteSessionCacheKeys(c, { adminSessions, sessions });
  });
};

export const deleteSessionRows = async (
  db: Omit<Context["var"]["db"], "$client">,
  scope: SessionScope,
) => {
  const [sessions, adminSessions, pushSubscriptions] = await Promise.all([
    db
      .delete(core_sessions)
      .where(userSessionsIn(scope))
      .returning(userSessionColumns),
    db
      .delete(core_admin_sessions)
      .where(adminSessionsIn(scope))
      .returning(adminSessionColumns),
    // A signed-out device stops getting the member's push notifications.
    db
      .delete(core_push_subscriptions)
      .where(
        and(
          eq(core_push_subscriptions.userId, scope.userId),
          scope.deviceId === undefined
            ? undefined
            : eq(core_push_subscriptions.deviceId, scope.deviceId),
        ),
      )
      .returning({
        id: core_push_subscriptions.id,
        userId: core_push_subscriptions.userId,
      }),
  ]);

  return { sessions, adminSessions, pushSubscriptions, scope };
};

export const finishSessionRevocation = async (
  c: Context,
  {
    scope,
    sessions,
    adminSessions,
    pushSubscriptions,
  }: Awaited<ReturnType<typeof deleteSessionRows>>,
): Promise<void> => {
  await deleteSessionCacheKeys(c, { adminSessions, sessions });
  realtime.closeUserConnections(scope.userId, scope.deviceId ?? null);
  await new UserPresenceModel(c).removeSessions({
    tokenHashes: sessions.map(({ token }) => token),
    userId: scope.userId,
  });
  await emitPushUnsubscribed(c, pushSubscriptions);
  await c.get("events").emit(userSessionsRevokedEvent, {
    deviceId: scope.deviceId ?? null,
    sessions: sessions.length + adminSessions.length,
    userId: scope.userId,
  });
};

export const revokeSessions = async (
  c: Context,
  scope: SessionScope,
): Promise<void> => {
  await finishSessionRevocation(c, await deleteSessionRows(c.get("db"), scope));
};
