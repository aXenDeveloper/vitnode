import type { Context } from "hono";

import type { LoadedPreferences } from "./settings";

import { refreshCompany } from "./company";
import { cancelInvitesTo } from "./group-invites";
import { recheckGlobalRoom } from "./live/recheck";
import { publishAccount } from "./publish";
import { cancelScheduledDirect } from "./scheduled-dispatch";

/**
 * After a member saved their choices: their own tabs, and the open windows of
 * others where it changes what is possible - private messages turned off,
 * receipts or AI consent changed. Others only learn that something about the
 * conversation changed and read it again.
 */
export const announcePreferences = async (
  c: Context,
  userId: number,
  before: LoadedPreferences,
  after: LoadedPreferences,
): Promise<void> => {
  if (before.allowInvites && !after.allowInvites) {
    await cancelInvitesTo(c.get("db"), userId);
  }
  if (before.allowDirect && !after.allowDirect) {
    await cancelScheduledDirect(c, userId);
  }
  const isWide =
    before.shareReceipts !== after.shareReceipts ||
    before.aiPrivate !== after.aiPrivate;
  if (isWide || before.allowDirect !== after.allowDirect) {
    await refreshCompany(c, userId, isWide ? ["direct", "group"] : ["direct"]);
  }
  if (before.shareTyping !== after.shareTyping) await recheckGlobalRoom(userId);
  publishAccount(c, [userId]);
};
