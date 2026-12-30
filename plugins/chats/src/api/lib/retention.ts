import type { Context } from "hono";

import { core_files } from "@vitnode/api/database/files";
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import type { ChatsSettings } from "@/contract/settings";
import type { ConversationKind } from "@/contract/values";

import {
  chats_conversations,
  chats_invites,
  chats_restrictions,
  chats_starts,
} from "@/database/conversations";
import {
  chats_files,
  chats_messages,
  chats_scheduled,
} from "@/database/messages";
import { manifest } from "@/manifest.gen";

import { cancelAiRuns, dropDerivedAi, purgeExpiredAi } from "./ai/invalidate";
import { deliverChange } from "./deliver";
import { releaseMessageFiles } from "./files";
import { CHATS_FOLDER, queueFileDrop } from "./files-cleanup";
import { isCountedInvite } from "./limits";
import { purgeConversation } from "./purge";
import { loadChatsSettings } from "./settings";

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 300;
/** How long one cleanup keeps going; the next run takes up what is left. */
const BUDGET_MS = 40_000;
/** Attached but never sent, or stored and never attached. */
const UNSENT_FILE_DAYS = 1;
const FINISHED_SCHEDULED_DAYS = 30;
const RESTRICTION_LOG_DAYS = 365;

const daysAgo = (days: number): Date => new Date(Date.now() - days * DAY_MS);

/** Runs `step` until it takes less than a full batch or time is up. */
const drain = async (
  until: number,
  step: () => Promise<number>,
): Promise<void> => {
  while (Date.now() < until && (await step()) >= BATCH);
};

/**
 * Deletes one batch of messages past their age, with their files, translations,
 * summaries, reactions and pins. `SKIP LOCKED` leaves out what someone is
 * editing or removing right now. Open windows are told, so they let go of what
 * they hold. Returns how many went.
 */
export const deleteOldMessages = async (
  c: Context,
  kinds: readonly ConversationKind[],
  before: Date,
): Promise<number> => {
  const { byConversation, withGaps } = await c
    .get("db")
    .transaction(async tx => {
      const rows = await tx
        .select({
          conversationId: chats_messages.conversationId,
          id: chats_messages.id,
          sequence: chats_messages.sequence,
        })
        .from(chats_messages)
        .innerJoin(
          chats_conversations,
          eq(chats_conversations.id, chats_messages.conversationId),
        )
        .where(
          and(
            lt(chats_messages.createdAt, before),
            inArray(chats_conversations.kind, [...kinds]),
          ),
        )
        .orderBy(asc(chats_messages.createdAt))
        .limit(BATCH)
        .for("update", { of: chats_messages, skipLocked: true });
      const byConversation = Map.groupBy(rows, row => row.conversationId);
      for (const [conversationId, messages] of byConversation) {
        await dropDerivedAi(tx, {
          conversationId,
          messageIds: messages.map(row => row.id),
        });
      }
      const ids = rows.map(row => row.id);
      if (ids.length > 0) {
        await releaseMessageFiles(c, tx, ids);
        await tx.delete(chats_messages).where(inArray(chats_messages.id, ids));
      }

      // Windows let go of everything before the oldest message left. Where a
      // skipped one is older than those that went, that does not tell them.
      const withGaps =
        rows.length === 0
          ? []
          : await tx
              .selectDistinct({ id: chats_messages.conversationId })
              .from(chats_messages)
              .where(
                or(
                  ...[...byConversation].map(([conversationId, messages]) =>
                    and(
                      eq(chats_messages.conversationId, conversationId),
                      lt(
                        chats_messages.sequence,
                        Math.max(...messages.map(row => row.sequence)),
                      ),
                    ),
                  ),
                ),
              );

      return { byConversation, withGaps: new Set(withGaps.map(row => row.id)) };
    });
  for (const [conversationId, messages] of byConversation) {
    cancelAiRuns(
      conversationId,
      messages.map(row => row.id),
    );
    await deliverChange(c, {
      conversationId,
      isNew: false,
      isReload: withGaps.has(conversationId),
    });
  }

  return [...byConversation.values()].flat().length;
};

/** Which messages are past the age the site keeps them; `null` keeps that kind forever. */
export const retentionCutoffs = ({
  globalRetentionDays,
  privateRetentionDays,
}: Pick<ChatsSettings, "globalRetentionDays" | "privateRetentionDays">): {
  before: Date;
  kinds: ConversationKind[];
}[] => [
  ...(globalRetentionDays === null
    ? []
    : [
        {
          before: daysAgo(globalRetentionDays),
          kinds: ["global" as const],
        },
      ]),
  ...(privateRetentionDays === null
    ? []
    : [
        {
          before: daysAgo(privateRetentionDays),
          kinds: ["direct" as const, "group" as const],
        },
      ]),
];

const applyRetention = async (c: Context, until: number): Promise<void> => {
  const cutoffs = retentionCutoffs(await loadChatsSettings(c.get("db")));
  for (const { before, kinds } of cutoffs) {
    await drain(until, async () => await deleteOldMessages(c, kinds, before));
  }
};

/** Attachments nobody sent. One waiting on a scheduled message stays with it. */
export const deleteUnsentFiles = async (c: Context): Promise<number> =>
  await c.get("db").transaction(async tx => {
    const gone = await tx
      .delete(chats_files)
      .where(
        inArray(
          chats_files.id,
          tx
            .select({ id: chats_files.id })
            .from(chats_files)
            .where(
              and(
                isNull(chats_files.messageId),
                isNull(chats_files.scheduledId),
                lt(chats_files.createdAt, daysAgo(UNSENT_FILE_DAYS)),
              ),
            )
            .limit(BATCH)
            .for("update", { skipLocked: true }),
        ),
      )
      .returning({ fileId: chats_files.fileId });
    await queueFileDrop(
      c,
      tx,
      gone.map(row => row.fileId),
    );

    return gone.length;
  });

/** Stored files no row points at: an upload that failed half-way, or a group's row that went first. */
const sweepStoredFiles = async (c: Context): Promise<void> => {
  const db = c.get("db");
  const rows = await db
    .select({ id: core_files.id })
    .from(core_files)
    .where(
      and(
        eq(core_files.pluginId, manifest.id),
        eq(core_files.folder, CHATS_FOLDER),
        lt(core_files.createdAt, daysAgo(UNSENT_FILE_DAYS)),
        notExists(
          db
            .select({ one: sql`1` })
            .from(chats_files)
            .where(eq(chats_files.fileId, core_files.id)),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(chats_conversations)
            .where(eq(chats_conversations.avatarFileId, core_files.id)),
        ),
      ),
    )
    .limit(BATCH);
  if (rows.length === 0) return;
  await db.transaction(async tx => {
    await queueFileDrop(
      c,
      tx,
      rows.map(row => row.id),
    );
  });
};

/** Invitations nobody answered in time. An unanswered message request needs no job: it reads as closed by its date. */
const expireInvites = async (c: Context): Promise<void> => {
  const now = new Date();
  await c
    .get("db")
    .update(chats_invites)
    .set({ respondedAt: now, status: "expired" })
    .where(
      and(
        eq(chats_invites.status, "pending"),
        lt(chats_invites.expiresAt, now),
      ),
    );
};

const deleteFinishedRows = async (c: Context): Promise<void> => {
  const db = c.get("db");
  const scheduledBefore = daysAgo(FINISHED_SCHEDULED_DAYS);
  await db
    .delete(chats_scheduled)
    .where(
      and(
        ne(chats_scheduled.status, "pending"),
        lt(chats_scheduled.sendAt, scheduledBefore),
        lt(chats_scheduled.createdAt, scheduledBefore),
      ),
    );
  await db
    .delete(chats_restrictions)
    .where(lt(chats_restrictions.expiresAt, daysAgo(RESTRICTION_LOG_DAYS)));
  // The daily limit only looks back 24 hours.
  await db.delete(chats_starts).where(lt(chats_starts.createdAt, daysAgo(7)));
};

/** Deleted groups whose own job did not finish, and direct chats both sides' accounts left. */
const purgeLeftovers = async (c: Context, until: number): Promise<void> => {
  const db = c.get("db");
  const isAbandoned: SQL | undefined = and(
    eq(chats_conversations.kind, "direct"),
    isNull(chats_conversations.directLowId),
    isNull(chats_conversations.directHighId),
  );
  await db
    .update(chats_conversations)
    .set({ deletedAt: new Date() })
    .where(and(isAbandoned, isNull(chats_conversations.deletedAt)));
  const rows = await db
    .select({ id: chats_conversations.id })
    .from(chats_conversations)
    .where(
      and(
        isNotNull(chats_conversations.deletedAt),
        or(
          isAbandoned,
          lt(chats_conversations.deletedAt, new Date(Date.now() - 60 * 60_000)),
        ),
        // Already emptied, and only waiting for its invitations to stop counting.
        or(
          isNotNull(chats_conversations.name),
          notExists(
            db
              .select({ id: chats_invites.id })
              .from(chats_invites)
              .where(
                and(
                  eq(chats_invites.conversationId, chats_conversations.id),
                  isCountedInvite(),
                ),
              ),
          ),
        ),
      ),
    )
    .limit(50);
  for (const { id } of rows) {
    if (Date.now() > until || !(await purgeConversation(c, id))) return;
  }
};

/**
 * The hourly cleanup: old messages, unsent files, unanswered invitations and
 * expired AI results. Every step takes bounded batches and can run again, so
 * stopping anywhere loses nothing.
 */
export const cleanUpChats = async (c: Context): Promise<void> => {
  const until = Date.now() + BUDGET_MS;
  await expireInvites(c);
  await deleteFinishedRows(c);
  await purgeExpiredAi(c.get("db"), { limit: 1000 });
  await applyRetention(c, until);
  await drain(until, async () => await deleteUnsentFiles(c));
  await sweepStoredFiles(c);
  await purgeLeftovers(c, until);
};
