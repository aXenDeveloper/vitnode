import type { RichTextDocument } from "@vitnode/api/content/rich-text";
import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { canonicalTimeZone } from "@vitnode/api/lib/time-zone";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";

import type { ScheduledMessage } from "@/contract/messages";

import { MAX_SCHEDULED_PER_MEMBER } from "@/contract/values";
import {
  chats_files,
  chats_messages,
  chats_scheduled,
} from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { Access } from "./access";
import type { Actor, Db } from "./viewer";

import { assertCanWrite, loadAccess, visibleMessages } from "./access";
import { isBodyEmpty } from "./body";
import { refuse } from "./errors";
import { assertCanAttach, claimFiles, toChatFile } from "./files";
import { assertMayAct } from "./groups";
import { holdQuota } from "./limits";
import { contextOn } from "./request-context";
import { prepareBody } from "./write-message";

export type ScheduledRow = typeof chats_scheduled.$inferSelect;

const MIN_AHEAD_MS = 60_000;
const MAX_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;

/** The rows as their sender sees them, with their files, in two reads at most. */
export const toScheduled = async (
  db: Db,
  rows: readonly ScheduledRow[],
): Promise<ScheduledMessage[]> => {
  if (rows.length === 0) return [];
  const files = await db
    .select()
    .from(chats_files)
    .where(
      inArray(
        chats_files.scheduledId,
        rows.map(row => row.id),
      ),
    )
    .orderBy(asc(chats_files.position));

  return rows.map(row => ({
    body: row.body,
    conversationId: row.conversationId,
    files: files.filter(file => file.scheduledId === row.id).map(toChatFile),
    id: row.id,
    sendAt: row.sendAt.toISOString(),
    status: row.status,
    timeZone: row.timeZone,
    version: row.version,
  }));
};

/** The instant and its zone, for a time between a minute and a year ahead. */
const readTime = (sendAt: string, timeZone: string) => {
  const at = new Date(sendAt);
  const ahead = at.getTime() - Date.now();
  const zone = canonicalTimeZone(timeZone);
  if (!zone || !(ahead >= MIN_AHEAD_MS && ahead <= MAX_AHEAD_MS)) {
    return refuse("schedule_time");
  }

  return { sendAt: at, timeZone: zone };
};

/** The site's switch and the member's role, checked again when the message is due. */
export const assertCanSchedule = async (
  c: Context,
  { settings, viewer }: Pick<Access, "settings" | "viewer">,
): Promise<void> => {
  if (!settings.scheduledEnabled) refuse("feature_off");
  if (!(await getRoleSetting(c, roleSettings.messages.schedule, viewer))) {
    refuse("not_allowed");
  }
};

/** Cleans and filters the text now, so the sender hears about it while they can still change it. */
const cleanFor = async (
  scoped: Context,
  {
    body,
    hasFiles,
    isGlobal,
    viewer,
  }: {
    body: RichTextDocument;
    hasFiles: boolean;
    isGlobal: boolean;
    viewer: Actor;
  },
): Promise<RichTextDocument> => {
  const { clean, needsReview } = await prepareBody(scoped, viewer, body);
  if (isBodyEmpty(clean.body) && !hasFiles) refuse("invalid_content");
  if (needsReview && isGlobal) refuse("blocked_words");

  return clean.body;
};

export interface ScheduleInput {
  body: RichTextDocument;
  fileIds?: number[];
  replyToId?: null | number;
  sendAt: string;
  timeZone: string;
}

/** Keeps a message to send later. Nobody but its sender knows of it until then. */
export const scheduleMessage = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
  input: ScheduleInput,
): Promise<ScheduledRow> => {
  const time = readTime(input.sendAt, input.timeZone);
  const fileIds = input.fileIds ?? [];

  return await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    await assertMayAct(tx, viewer);
    await holdQuota(tx, viewer.id);
    const access = await loadAccess(scoped, tx, { conversationId, viewer });
    await assertCanWrite(scoped, tx, access);
    await assertCanSchedule(scoped, access);
    if (fileIds.length > 0) {
      await assertCanAttach(scoped, access, fileIds);
    }
    const body = await cleanFor(scoped, {
      body: input.body,
      hasFiles: fileIds.length > 0,
      isGlobal: access.conversation.kind === "global",
      viewer,
    });
    if (input.replyToId) {
      const [target] = await tx
        .select({ id: chats_messages.id })
        .from(chats_messages)
        .where(
          and(
            eq(chats_messages.id, input.replyToId),
            eq(chats_messages.conversationId, conversationId),
            isNull(chats_messages.deletedAt),
            visibleMessages(tx, viewer.id),
          ),
        )
        .limit(1);
      if (!target) refuse("not_found");
    }
    const [pending] = await tx
      .select({ value: count() })
      .from(chats_scheduled)
      .where(
        and(
          eq(chats_scheduled.senderId, viewer.id),
          eq(chats_scheduled.status, "pending"),
        ),
      );
    if ((pending?.value ?? 0) >= MAX_SCHEDULED_PER_MEMBER) {
      refuse("too_many_scheduled", { limit: MAX_SCHEDULED_PER_MEMBER });
    }

    const [row] = await tx
      .insert(chats_scheduled)
      .values({
        ...time,
        body,
        conversationId,
        replyToId: input.replyToId ?? null,
        senderId: viewer.id,
      })
      .returning();
    await claimFiles(tx, {
      conversationId,
      fileIds,
      scheduledId: row.id,
      uploaderId: viewer.id,
    });

    return row;
  });
};

/** Changes the text or time of a message that has not gone out. */
export const editScheduled = async (
  c: Context,
  viewer: Actor,
  id: number,
  input: {
    body?: RichTextDocument;
    sendAt?: string;
    timeZone?: string;
    version: number;
  },
): Promise<ScheduledRow> =>
  await c.get("db").transaction(async tx => {
    await assertMayAct(tx, viewer);
    const [row] = await tx
      .select()
      .from(chats_scheduled)
      .where(
        and(
          eq(chats_scheduled.id, id),
          eq(chats_scheduled.senderId, viewer.id),
        ),
      )
      .for("update");
    if (!row) return refuse("not_found");
    if (row.status !== "pending" || row.version !== input.version) {
      return refuse("conflict");
    }
    const scoped = contextOn(c, tx);
    const { conversation } = await loadAccess(scoped, tx, {
      conversationId: row.conversationId,
      viewer,
    });
    const [files] = await tx
      .select({ value: count() })
      .from(chats_files)
      .where(eq(chats_files.scheduledId, id));
    const [updated] = await tx
      .update(chats_scheduled)
      .set({
        ...(input.body && {
          body: await cleanFor(scoped, {
            body: input.body,
            hasFiles: (files?.value ?? 0) > 0,
            isGlobal: conversation.kind === "global",
            viewer,
          }),
        }),
        ...((input.sendAt !== undefined || input.timeZone !== undefined) &&
          readTime(
            input.sendAt ?? row.sendAt.toISOString(),
            input.timeZone ?? row.timeZone,
          )),
        version: row.version + 1,
      })
      .where(eq(chats_scheduled.id, id))
      .returning();

    return updated;
  });
