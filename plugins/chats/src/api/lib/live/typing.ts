import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { ConversationKind } from "@/contract/values";

import type { Access } from "../access";

import { findWriteBlock, loadAccess, loadMemberIds } from "../access";
import { loadActor } from "../groups";
import { contextOn } from "../request-context";
import { loadPreferences } from "../settings";

export interface TypingAudience {
  kind: ConversationKind;
  /** Members a signal of this one must not reach: a block or ignore either way. */
  excluded: number[];
  /** Whom to tell. Empty for the global chat, whose open panels are known to the socket host. */
  userIds: number[];
}

/**
 * Who may see that this member is typing here, or `null` when nobody may: they
 * keep it to themselves, or could not send a message here now. Everything is
 * read live, since the connection may be hours old.
 */
export const loadTypingAudience = async (
  c: Context,
  userId: number,
  conversationId: number,
): Promise<null | TypingAudience> => {
  const db = c.get("db");
  const scoped = contextOn(c, db);
  const viewer = await loadActor(db, userId);
  if (!viewer) return null;
  let access: Access;
  try {
    access = await loadAccess(scoped, db, { conversationId, viewer });
  } catch (error) {
    if (error instanceof HTTPException) return null;
    throw error;
  }
  const { conversation, preferences, relations, settings } = access;
  if (!preferences.shareTyping) return null;
  if (await findWriteBlock(scoped, db, access)) return null;
  const excluded = [
    ...new Set([
      ...relations.blocked,
      ...relations.ignored,
      ...relations.ignoredBy,
    ]),
  ];
  if (conversation.kind === "global") {
    return { excluded, kind: "global", userIds: [] };
  }
  const isExcluded = new Set([userId, ...excluded]);
  const others = (await loadMemberIds(db, conversationId)).filter(
    id => !isExcluded.has(id),
  );
  const choices = await loadPreferences(db, settings, others);

  return {
    excluded,
    kind: conversation.kind,
    userIds: others.filter(id => choices.get(id)?.shareTyping),
  };
};
