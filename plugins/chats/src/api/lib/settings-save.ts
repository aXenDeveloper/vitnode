import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { ChatsSettings } from "@/contract/settings";

import { chatsChannel } from "@/contract/live";
import { zodChatsSettings } from "@/contract/settings";
import { chats_conversations } from "@/database/conversations";
import { chats_settings } from "@/database/settings";
import { manifest } from "@/manifest.gen";

import { refuse } from "./errors";
import { recheckGlobalRoom } from "./live/recheck";
import { newEventId, publishToGlobal } from "./publish";
import { loadChatsSettings } from "./settings";

type SavedSettings = ChatsSettings & { revision: number };

const changedKeys = (before: ChatsSettings, after: ChatsSettings) =>
  (Object.keys(zodChatsSettings.shape) as (keyof ChatsSettings)[]).filter(
    key => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );

/** Tells open browsers to read the settings again, and empties the global chat when it was turned off. */
const announce = async (
  c: Context,
  before: ChatsSettings,
  after: ChatsSettings,
): Promise<void> => {
  if (before.globalEnabled && !after.globalEnabled) {
    const [global] = await c
      .get("db")
      .select({ id: chats_conversations.id })
      .from(chats_conversations)
      .where(eq(chats_conversations.kind, "global"))
      .limit(1);
    if (global) {
      publishToGlobal(c, {
        conversationId: global.id,
        eventId: newEventId(),
        type: "revoked",
      });
    }
    await recheckGlobalRoom(null);
  }
  c.get("realtime").broadcast(chatsChannel, {
    eventId: newEventId(),
    type: "settings",
  });
};

/**
 * Saves the site's chats settings over the revision the admin edited; another
 * one in between is a `conflict`. The log keeps which settings changed.
 */
export const saveChatsSettings = async (
  c: Context,
  adminId: number,
  { revision, ...input }: SavedSettings,
): Promise<SavedSettings> => {
  const values = zodChatsSettings.parse(input);
  const result = await c.get("db").transaction(async tx => {
    await tx
      .insert(chats_settings)
      .values({ revision: 0, values: {} })
      .onConflictDoNothing();
    await tx
      .select({ id: chats_settings.id })
      .from(chats_settings)
      .where(eq(chats_settings.id, 1))
      .for("update");
    const before = await loadChatsSettings(tx);
    if (before.revision !== revision) return refuse("conflict");
    const changed = changedKeys(before, values);
    if (changed.length === 0) return { after: before, before, changed };

    await tx
      .update(chats_settings)
      .set({ revision: revision + 1, updatedById: adminId, values })
      .where(eq(chats_settings.id, 1));
    await c.get("audit").record(
      {
        action: "settings.updated",
        area: "admin",
        metadata: { changed },
        pluginId: manifest.id,
        target: { id: "chats", type: "settings" },
      },
      { tx },
    );

    return { after: { ...values, revision: revision + 1 }, before, changed };
  });
  if (result.changed.length > 0) {
    await announce(c, result.before, result.after);
  }

  return result.after;
};
