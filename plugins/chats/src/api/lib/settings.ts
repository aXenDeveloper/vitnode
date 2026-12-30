import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";

import type { ChatsPreferences, ChatsSettings } from "@/contract/settings";

import { zodChatsPreferences, zodChatsSettings } from "@/contract/settings";
import { chats_preferences, chats_settings } from "@/database/settings";

import type { Db } from "./viewer";

/** Stored values over today's defaults; one that no longer fits falls back alone. */
const withDefaults = <T extends Record<string, unknown>>(
  schema: {
    shape: Record<string, { safeParse: (v: unknown) => { success: boolean } }>;
    parse: (value: unknown) => T;
  },
  stored: Record<string, unknown>,
): T =>
  schema.parse(
    Object.fromEntries(
      Object.entries(stored).filter(
        ([key, value]) => schema.shape[key]?.safeParse(value).success,
      ),
    ),
  );

/** The site's chats settings, read live: turning a feature off counts on the next request. */
export const loadChatsSettings = async (
  db: Db,
): Promise<ChatsSettings & { revision: number }> => {
  const [row] = await db
    .select({
      revision: chats_settings.revision,
      values: chats_settings.values,
    })
    .from(chats_settings)
    .where(eq(chats_settings.id, 1))
    .limit(1);

  return {
    ...withDefaults(zodChatsSettings, row?.values ?? {}),
    revision: row?.revision ?? 0,
  };
};

export type LoadedPreferences = ChatsPreferences & { aiRevision: number };

type PreferencesRow = typeof chats_preferences.$inferSelect;

const preferencesOf = (
  row: PreferencesRow | undefined,
  settings: Pick<ChatsSettings, "defaultAudience">,
): LoadedPreferences => ({
  ...withDefaults(zodChatsPreferences, {
    audience: settings.defaultAudience,
    ...row?.values,
    ...(row && {
      aiGlobal: row.aiGlobal,
      aiPrivate: row.aiPrivate,
      allowDirect: row.allowDirect,
      allowInvites: row.allowInvites,
      shareReceipts: row.shareReceipts,
      shareTyping: row.shareTyping,
    }),
  }),
  aiRevision: row?.aiRevision ?? 0,
});

/** Every asked member's choices, the defaults for those without any. One query. */
export const loadPreferences = async (
  db: Db,
  settings: Pick<ChatsSettings, "defaultAudience">,
  userIds: readonly number[],
): Promise<Map<number, LoadedPreferences>> => {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(chats_preferences)
    .where(inArray(chats_preferences.userId, ids));
  const byId = new Map(rows.map(row => [row.userId, row]));

  return new Map(ids.map(id => [id, preferencesOf(byId.get(id), settings)]));
};

export const loadPreferencesOf = async (
  db: Db,
  settings: Pick<ChatsSettings, "defaultAudience">,
  userId: number,
): Promise<LoadedPreferences> =>
  (await loadPreferences(db, settings, [userId])).get(userId) ??
  preferencesOf(undefined, settings);

/**
 * Saves some of a member's choices over the rest. The caller announces it and
 * drops AI results when `aiPrivate` or `aiGlobal` changed.
 */
export const savePreferences = async (
  c: Context,
  userId: number,
  change: Partial<ChatsPreferences>,
): Promise<{ after: LoadedPreferences; before: LoadedPreferences }> =>
  await c.get("db").transaction(async tx => {
    const settings = await loadChatsSettings(tx);
    await tx
      .insert(chats_preferences)
      .values({ userId, values: {} })
      .onConflictDoNothing();
    const [row] = await tx
      .select()
      .from(chats_preferences)
      .where(eq(chats_preferences.userId, userId))
      .for("update");
    const before = preferencesOf(row, settings);
    const { aiRevision, ...current } = before;
    const next = zodChatsPreferences.parse({ ...current, ...change });
    const aiChanged =
      next.aiPrivate !== before.aiPrivate || next.aiGlobal !== before.aiGlobal;
    await tx
      .update(chats_preferences)
      .set({
        aiGlobal: next.aiGlobal,
        aiPrivate: next.aiPrivate,
        aiRevision: aiRevision + (aiChanged ? 1 : 0),
        allowDirect: next.allowDirect,
        allowInvites: next.allowInvites,
        shareReceipts: next.shareReceipts,
        shareTyping: next.shareTyping,
        values: next,
      })
      .where(eq(chats_preferences.userId, userId));

    return {
      after: { ...next, aiRevision: aiRevision + (aiChanged ? 1 : 0) },
      before,
    };
  });
