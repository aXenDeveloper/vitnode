import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { MessageRef } from "./message-changes";
import type { Actor } from "./viewer";

import { loadAccess } from "./access";
import { isBodyEmpty, resolveMentions } from "./body";
import { refuse } from "./errors";
import { findVisibleMessage } from "./history";
import { sendMessage } from "./send";

/**
 * Sends a copy of a message to other conversations of the viewer.
 *
 * What may be forwarded: the viewer's own messages from anywhere, and any
 * message of the global chat, which every member can read anyway. Somebody
 * else's words from a direct or group chat stay there (`forward_private`): they
 * were written for the people in it. Only the text travels. Files, page cards
 * and replies are left behind, since the destination may not be allowed to open
 * them, and mentions become plain text, so forwarding never alerts anyone by
 * name. The copy is marked as forwarded, names no source and cannot be edited.
 *
 * Every destination is a normal send of the viewer, with its own limits, blocks
 * and settings; one that refuses ends up in `refused` without a reason.
 */
export const forwardMessage = async (
  c: Context,
  viewer: Actor,
  { conversationId, messageId }: MessageRef,
  { clientId, conversationIds }: { clientId: string; conversationIds: number[] },
): Promise<{ refused: number[]; sent: number[] }> => {
  const db = c.get("db");
  const access = await loadAccess(c, db, { conversationId, viewer });
  const source = await findVisibleMessage(db, access, messageId);
  if (source.deletedAt || source.system || !source.body) {
    return refuse("not_found");
  }
  if (
    source.senderId !== viewer.id &&
    access.conversation.kind !== "global"
  ) {
    refuse("forward_private");
  }
  if (isBodyEmpty(source.body)) refuse("invalid_content");
  const { body } = resolveMentions(source.body, {
    mentionAll: false,
    people: new Map(),
  });

  const sent: number[] = [];
  const refused: number[] = [];
  // One after another: they share the viewer's rate limit.
  for (const id of new Set(conversationIds)) {
    try {
      await sendMessage(c, {
        conversationId: id,
        input: { body, clientId: `${clientId}:${String(id)}` },
        isForwarded: true,
        viewer,
      });
      sent.push(id);
    } catch (error) {
      if (!(error instanceof HTTPException) || error.status >= 500) throw error;
      refused.push(id);
    }
  }

  return { refused, sent };
};
