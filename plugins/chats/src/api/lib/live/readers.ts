import type { Context } from "hono";

import { roleSettings } from "@/role-settings";

import { loadStandings } from "../access";
import { loadRoleValues } from "../role-values";
import { loadChatsSettings, loadPreferences } from "../settings";

export interface GlobalReader {
  /** Whether they share when they type, and so see when others do. */
  sharesTyping: boolean;
}

/**
 * Who of `userIds` may follow the global chat right now. Reads the site switch,
 * accounts, all of their roles and their choice live, in a fixed number of
 * queries: a socket's own idea of its member is as old as the connection.
 */
export const loadGlobalReaders = async (
  c: Context,
  userIds: readonly number[],
): Promise<Map<number, GlobalReader>> => {
  const db = c.get("db");
  const settings = await loadChatsSettings(db);
  if (!settings.globalEnabled || userIds.length === 0) return new Map();
  const [canUse, canRead, standings, preferences] = await Promise.all([
    loadRoleValues(c, db, roleSettings.access.use, userIds),
    loadRoleValues(c, db, roleSettings.global.read, userIds),
    loadStandings(c, db, userIds),
    loadPreferences(db, settings, userIds),
  ]);

  return new Map(
    userIds
      .filter(
        id =>
          canUse.get(id) === true &&
          canRead.get(id) === true &&
          // Someone who may not post can still read; someone suspended is a guest.
          !["gone", "suspended"].includes(standings.get(id) ?? "gone"),
      )
      .map(id => [
        id,
        { sharesTyping: preferences.get(id)?.shareTyping ?? false },
      ]),
  );
};
