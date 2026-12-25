import type { Context } from "hono";

import { and, eq, isNull } from "drizzle-orm";

import {
  chats_conversations,
  chats_members,
} from "@/database/conversations";
import { chats_messages } from "@/database/messages";

import type { InviteOutcome } from "./group-invites";
import type { Actor } from "./viewer";

import { refuse } from "./errors";
import { cleanGroupText } from "./group-details";
import { inviteMembers } from "./group-invites";
import { assertMayAct, loadMaxMembers } from "./groups";
import {
  assertCanOwnGroup,
  assertCanStart,
  holdQuota,
  recordStart,
} from "./limits";
import { contextOn } from "./request-context";
import { appendSystemMessage } from "./send";
import { loadChatsSettings } from "./settings";

export interface CreateGroupInput {
  clientId: string;
  description?: null | string;
  memberIds: readonly number[];
  name: string;
  shareHistory: boolean;
}

/**
 * Creates a group owned by the member and invites the rest: one start from
 * their rolling 24 hours, one active conversation and one owned group. Sending
 * the same `clientId` again answers with the group it made the first time.
 */
export const createGroup = async (
  c: Context,
  viewer: Actor,
  input: CreateGroupInput,
): Promise<{
  conversationId: number;
  invites: InviteOutcome | null;
  isNew: boolean;
}> => {
  const [name, description] = await Promise.all([
    cleanGroupText(c, viewer, input.name),
    cleanGroupText(c, viewer, input.description ?? ""),
  ]);

  return await c.get("db").transaction(async tx => {
    const settings = await loadChatsSettings(tx);
    if (!settings.groupsEnabled) refuse("feature_off");
    await assertMayAct(tx, viewer);
    await holdQuota(tx, viewer.id);

    // The group's first timeline entry keeps the id of the request that made it.
    const [existing] = await tx
      .select({ id: chats_conversations.id })
      .from(chats_conversations)
      .innerJoin(
        chats_messages,
        and(
          eq(chats_messages.conversationId, chats_conversations.id),
          eq(chats_messages.sequence, 1),
        ),
      )
      .where(
        and(
          eq(chats_conversations.ownerId, viewer.id),
          eq(chats_conversations.kind, "group"),
          isNull(chats_conversations.deletedAt),
          eq(chats_messages.clientId, input.clientId),
        ),
      )
      .limit(1);
    if (existing) {
      return { conversationId: existing.id, invites: null, isNew: false };
    }

    await assertCanStart(c, tx, viewer);
    await assertCanOwnGroup(c, tx, viewer);
    const max = await loadMaxMembers(c, tx, viewer.id);
    const others = new Set(input.memberIds.filter(id => id !== viewer.id));
    if (others.size + 1 > max) refuse("group_full", { limit: max });

    const [conversation] = await tx
      .insert(chats_conversations)
      .values({
        description: description || null,
        kind: "group",
        name,
        ownerId: viewer.id,
        shareHistory: input.shareHistory,
      })
      .returning();
    await recordStart(tx, viewer.id, conversation.id);
    await tx.insert(chats_members).values({
      conversationId: conversation.id,
      lastDeliveredSequence: 1,
      lastReadSequence: 1,
      role: "owner",
      userId: viewer.id,
    });
    const first = await appendSystemMessage(tx, conversation.id, {
      actorId: viewer.id,
      targetId: null,
      type: "group_created",
      value: name,
    });
    await tx
      .update(chats_messages)
      .set({ clientId: input.clientId })
      .where(eq(chats_messages.id, first.id));
    const invites = await inviteMembers(contextOn(c, tx), tx, {
      conversation,
      inviter: viewer,
      settings,
      userIds: [...others],
    });

    return { conversationId: conversation.id, invites, isNew: true };
  });
};
