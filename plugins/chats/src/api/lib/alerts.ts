import type { Context } from "hono";

import { core_user_blocks } from "@vitnode/api/database/user-blocks";
import { core_users } from "@vitnode/api/database/users";
import { wallClockAt } from "@vitnode/api/lib/time-zone";
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { ConversationKind } from "@/contract/values";

import { DEFAULT_NOTIFICATION_MODE } from "@/contract/values";
import { chats_members } from "@/database/conversations";
import { chats_mentions } from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { MessageRow } from "./message-row";
import type { LoadedPreferences } from "./settings";
import type { Db } from "./viewer";

import { effectiveNotificationMode } from "./notification-mode";
import { isInQuietHours } from "./policy";
import { loadRoleValues } from "./role-values";
import { loadChatsSettings, loadPreferences } from "./settings";

/** Members one message in the global chat may alert, whatever they set. */
const MAX_GLOBAL_ALERTS = 1000;

export interface AlertRecipient {
  /** A real mention of them, or an @all. */
  isMention: boolean;
  userId: number;
}

/** Whether a member asked for silence right now: do not disturb, or their quiet hours. */
export const isQuiet = (
  preferences: Pick<LoadedPreferences, "dndUntil" | "quietHours">,
  timeZone: null | string,
  now: Date = new Date(),
): boolean => {
  if (preferences.dndUntil && new Date(preferences.dndUntil) > now) return true;
  if (!preferences.quietHours) return false;
  let clock: { hour: number; minute: number };
  try {
    clock = wallClockAt(now, timeZone ?? "UTC");
  } catch {
    clock = wallClockAt(now, "UTC");
  }

  return isInQuietHours(clock.hour * 60 + clock.minute, preferences.quietHours);
};

/**
 * Who a new message may alert: active members other than its sender, after
 * each one's own setting, mute, do not disturb, quiet hours, blocks and
 * ignores. In the global chat that is only whoever turned alerts on there, up
 * to a fixed number; everyone else finds the message when they open it.
 */
export const loadAlertRecipients = async (
  c: Context,
  db: Db,
  {
    kind,
    row,
  }: {
    kind: ConversationKind;
    row: Pick<
      MessageRow,
      "conversationId" | "id" | "mentionsAll" | "senderId" | "system"
    >;
  },
): Promise<AlertRecipient[]> => {
  const { senderId } = row;
  if (senderId === null || row.system) return [];
  const now = new Date();
  const mode = sql`coalesce(${chats_members.notificationMode}, ${DEFAULT_NOTIFICATION_MODE[kind]})`;
  const isMention = sql<boolean>`(${row.mentionsAll}::boolean or ${chats_mentions.userId} is not null)`;
  const query = db
    .select({
      isMention,
      mutedUntil: chats_members.mutedUntil,
      notificationMode: chats_members.notificationMode,
      timeZone: core_users.timeZone,
      userId: chats_members.userId,
    })
    .from(chats_members)
    .innerJoin(core_users, eq(core_users.id, chats_members.userId))
    .leftJoin(
      chats_mentions,
      and(
        eq(chats_mentions.messageId, row.id),
        eq(chats_mentions.userId, chats_members.userId),
      ),
    )
    .where(
      and(
        eq(chats_members.conversationId, row.conversationId),
        eq(chats_members.state, "active"),
        ne(chats_members.userId, senderId),
        or(
          isNull(chats_members.mutedUntil),
          lte(chats_members.mutedUntil, now),
        ),
        sql`(${mode} = 'all' or (${mode} = 'mentions' and ${isMention}))`,
        // Blocked in either direction, or the recipient ignores the sender.
        sql`not exists (select 1 from ${core_user_blocks} where (${core_user_blocks.userId} = ${chats_members.userId} and ${core_user_blocks.blockedUserId} = ${senderId}) or (${core_user_blocks.level} = 'block' and ${core_user_blocks.userId} = ${senderId} and ${core_user_blocks.blockedUserId} = ${chats_members.userId}))`,
      ),
    );
  const rows = await (kind === "global"
    ? query.orderBy(sql`${isMention} desc`).limit(MAX_GLOBAL_ALERTS)
    : query);
  if (rows.length === 0) return [];

  const ids = rows.map(item => item.userId);
  const settings = await loadChatsSettings(db);
  const [preferences, readers] = await Promise.all([
    loadPreferences(db, settings, ids),
    kind === "global"
      ? loadRoleValues(c, db, roleSettings.global.read, ids)
      : null,
  ]);

  return rows
    .filter(item => {
      if (readers && !readers.get(item.userId)) return false;
      if (effectiveNotificationMode(kind, item, now) === "none") return false;
      const own = preferences.get(item.userId);

      return own !== undefined && !isQuiet(own, item.timeZone, now);
    })
    .map(item => ({ isMention: item.isMention, userId: item.userId }));
};

/** Brings a private conversation back to the inbox of members who archived it, unless they muted it. */
export const unarchive = async (
  tx: Db,
  conversationId: number,
): Promise<void> => {
  await tx
    .update(chats_members)
    .set({ archivedAt: null })
    .where(
      and(
        eq(chats_members.conversationId, conversationId),
        eq(chats_members.state, "active"),
        isNotNull(chats_members.archivedAt),
        or(
          isNull(chats_members.mutedUntil),
          lte(chats_members.mutedUntil, new Date()),
        ),
        or(
          isNull(chats_members.notificationMode),
          inArray(chats_members.notificationMode, ["all", "mentions"]),
        ),
      ),
    );
};
