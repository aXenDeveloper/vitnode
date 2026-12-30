import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import { chats_conversations, chats_members } from "@/database/conversations";
import { chats_files, chats_messages } from "@/database/messages";

import type { Db } from "./viewer";

import { cancelAiRuns, dropMemberAi } from "./ai/invalidate";
import { queueAnnouncement } from "./announce-changes";
import { eraseMessages } from "./erase-messages";
import { queueFileDrop } from "./files-cleanup";
import { closeGroup } from "./group-members";
import { touchGroup } from "./groups";

const BATCH = 1000;

/**
 * Hands each group they own to whoever has been in it longest, an admin before
 * a plain member. A group with nobody else in it is deleted. The heir's limits
 * are not asked: they did not choose this, and nobody loses the group over it.
 */
const passOnGroups = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<void> => {
  const groups = await tx
    .select({ id: chats_conversations.id })
    .from(chats_conversations)
    .where(
      and(
        eq(chats_conversations.kind, "group"),
        eq(chats_conversations.ownerId, userId),
        isNull(chats_conversations.deletedAt),
      ),
    )
    .orderBy(asc(chats_conversations.id))
    .for("update");
  for (const { id } of groups) {
    const [heir] = await tx
      .select({ memberId: chats_members.id, userId: chats_members.userId })
      .from(chats_members)
      .where(
        and(
          eq(chats_members.conversationId, id),
          eq(chats_members.state, "active"),
          ne(chats_members.userId, userId),
        ),
      )
      .orderBy(
        sql`${chats_members.role} = 'admin' desc`,
        asc(chats_members.joinedAt),
        asc(chats_members.id),
      )
      .limit(1);
    if (!heir) {
      await closeGroup(c, tx, id);
      continue;
    }
    // One owner at a time, also between the two statements.
    await tx
      .update(chats_members)
      .set({ role: "member" })
      .where(
        and(
          eq(chats_members.conversationId, id),
          eq(chats_members.userId, userId),
        ),
      );
    await tx
      .update(chats_members)
      .set({ role: "owner" })
      .where(eq(chats_members.id, heir.memberId));
    await touchGroup(
      tx,
      id,
      { ownerId: heir.userId },
      {
        actorId: null,
        targetId: heir.userId,
        type: "ownership_transferred",
        value: null,
      },
    );
  }
};

const eraseOwnMessages = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<number[]> => {
  const rows = await tx
    .selectDistinct({ conversationId: chats_messages.conversationId })
    .from(chats_messages)
    .where(eq(chats_messages.senderId, userId));
  const conversationIds = rows
    .map(row => row.conversationId)
    .sort((a, b) => a - b);
  for (const conversationId of conversationIds) {
    let after = 0;
    for (;;) {
      const batch = await tx
        .select({ id: chats_messages.id })
        .from(chats_messages)
        .where(
          and(
            eq(chats_messages.conversationId, conversationId),
            eq(chats_messages.senderId, userId),
            gt(chats_messages.id, after),
          ),
        )
        .orderBy(asc(chats_messages.id))
        .limit(BATCH);
      const ids = batch.map(row => row.id);
      const erased = await eraseMessages(c, tx, {
        actorId: null,
        conversationId,
        messageIds: ids,
      });
      cancelAiRuns(conversationId, erased);
      const last = ids.at(-1);
      if (last === undefined || ids.length < BATCH) break;
      after = last;
    }
  }

  return conversationIds;
};

/** Takes their id out of what a group's timeline says happened. */
const forgetInTimelines = async (tx: Db, userId: number): Promise<void> => {
  const names = (key: "actorId" | "targetId"): SQL =>
    sql`(${chats_messages.system}->>${key}::text)::int = ${userId}`;
  for (const key of ["actorId", "targetId"] as const) {
    await tx
      .update(chats_messages)
      .set({
        system: sql`jsonb_set(${chats_messages.system}, array[${key}]::text[], 'null'::jsonb)`,
      })
      .where(
        and(
          inArray(
            chats_messages.conversationId,
            tx
              .select({ id: chats_members.conversationId })
              .from(chats_members)
              .where(eq(chats_members.userId, userId)),
          ),
          names(key),
        ),
      );
  }
};

/**
 * Forgets a member. Their messages become tombstones without text, so the
 * other side's conversation still reads in order and keeps its own messages;
 * their files, scheduled messages, AI results and choices go. Runs inside the
 * erasure transaction, before core deletes the account; the foreign keys take
 * memberships, invitations, reactions and preferences with it.
 */
export const eraseMember = async (
  c: Context,
  tx: Db,
  userId: number,
): Promise<void> => {
  // Before any chats lock, in the order a send takes them.
  await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  await passOnGroups(c, tx, userId);
  const conversationIds = await dropMemberAi(tx, userId);
  const written = await eraseOwnMessages(c, tx, userId);
  await forgetInTimelines(tx, userId);
  const joined = await tx
    .select({ conversationId: chats_members.conversationId })
    .from(chats_members)
    .where(eq(chats_members.userId, userId));
  await queueAnnouncement(c, tx, [
    ...written,
    ...joined.map(row => row.conversationId),
  ]);

  const files = await tx
    .delete(chats_files)
    .where(
      or(
        eq(chats_files.uploaderId, userId),
        sql`${chats_files.scheduledId} in (select "id" from "chats_scheduled" where "senderId" = ${userId})`,
      ),
    )
    .returning({ fileId: chats_files.fileId });
  await queueFileDrop(
    c,
    tx,
    files.map(file => file.fileId),
  );
  for (const id of conversationIds) cancelAiRuns(id);
};
