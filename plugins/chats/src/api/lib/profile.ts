import type { Context } from "hono";

import type { ChatsPreferences, ViewerProfile } from "@/contract/settings";

import { zodPublicSettings } from "@/contract/settings";

import type { Actor } from "./viewer";

import { cancelAiRuns, dropMemberAi } from "./ai/invalidate";
import { readLimits } from "./limits";
import { announcePreferences } from "./preferences-announce";
import {
  loadChatsSettings,
  loadPreferencesOf,
  savePreferences,
} from "./settings";

/** The viewer's choices, the site's switches and what their roles allow, in one read. */
export const loadViewerProfile = async (
  c: Context,
  viewer: Actor,
): Promise<ViewerProfile> => {
  const db = c.get("db");
  const settings = await loadChatsSettings(db);
  const [{ aiRevision: _aiRevision, ...preferences }, limits] =
    await Promise.all([
      loadPreferencesOf(db, settings, viewer.id),
      readLimits(c, db, viewer),
    ]);

  return {
    limits,
    preferences,
    settings: zodPublicSettings.parse(settings),
    timeZone: c.get("user")?.timeZone ?? "UTC",
  };
};

/** Saves the choices sent and lets every one of them count at once, in open windows too. */
export const updatePreferences = async (
  c: Context,
  viewer: Actor,
  change: Partial<ChatsPreferences>,
): Promise<ViewerProfile> => {
  const { after, before } = await savePreferences(c, viewer.id, change);
  // Results made before a changed AI choice are void already by its revision.
  if (after.aiRevision !== before.aiRevision) {
    const ids = await c
      .get("db")
      .transaction(async tx => await dropMemberAi(tx, viewer.id));
    for (const id of ids) cancelAiRuns(id);
  }
  await announcePreferences(c, viewer.id, before, after);

  return await loadViewerProfile(c, viewer);
};
