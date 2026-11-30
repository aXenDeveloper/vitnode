import { eq, sql } from "drizzle-orm";

import type {
  FollowPreferences,
  FollowPreferencesView,
} from "@/lib/notifications/follow";

import { core_notification_user_state } from "@/database/notifications";
import { resolveFollowPreferences } from "@/lib/notifications/follow";

import type { NotificationsDb } from "./shared";

/**
 * A member's follow defaults and the account email mute, with defaults for a
 * member who has no notification state yet. Server-only.
 */
export const getFollowPreferences = async (
  db: NotificationsDb,
  userId: number,
): Promise<FollowPreferencesView> => {
  const [state] = await db
    .select({
      followPreferences: core_notification_user_state.followPreferences,
    })
    .from(core_notification_user_state)
    .where(eq(core_notification_user_state.userId, userId))
    .limit(1);

  return resolveFollowPreferences(state?.followPreferences);
};

/**
 * Saves the two follow defaults. Existing follows keep their delivery; the
 * account email mute is left as it is. Server-only.
 */
export const updateFollowPreferences = async (
  db: NotificationsDb,
  userId: number,
  preferences: FollowPreferences,
): Promise<FollowPreferencesView> => {
  const patch = {
    autoFollowOnReply: preferences.autoFollowOnReply,
    defaultDelivery: preferences.defaultDelivery,
  };
  const [row] = await db
    .insert(core_notification_user_state)
    .values({ followPreferences: patch, userId })
    .onConflictDoUpdate({
      set: {
        followPreferences: sql`COALESCE(${core_notification_user_state.followPreferences}, '{}'::jsonb) || ${sql.param(patch)}::jsonb`,
        updatedAt: new Date(),
      },
      target: core_notification_user_state.userId,
    })
    .returning({
      followPreferences: core_notification_user_state.followPreferences,
    });

  return resolveFollowPreferences(row?.followPreferences);
};

/**
 * Sets the account-wide follow email mute inside an existing transaction (the
 * one that bulk-edits per-type email preferences). Each follow keeps its saved
 * email mode, so turning email back on restores them. Server-only.
 */
export const setFollowEmailEnabled = async (
  tx: NotificationsDb,
  userId: number,
  enabled: boolean,
): Promise<void> => {
  await tx
    .update(core_notification_user_state)
    .set({
      followPreferences: sql`COALESCE(${core_notification_user_state.followPreferences}, '{}'::jsonb) || jsonb_build_object('emailEnabled', ${enabled}::boolean)`,
      updatedAt: new Date(),
    })
    .where(eq(core_notification_user_state.userId, userId));
};
