import type {
  ContentDatabase,
  ContentHistoricalMaintenance,
} from "@vitnode/api/content/server";
import type { Context } from "hono";

import { findContentModel } from "@vitnode/api/content/server";
import { core_users } from "@vitnode/api/database/users";
import { withoutRow } from "@vitnode/api/lib/api/error-without-row";
import {
  importInputIssue,
  zodImportedDate,
} from "@vitnode/api/lib/import-input";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { ForumHistoryError } from "./errors";

export const zodId = z.number().int().positive().max(2_147_483_647);
export const zodMoment = zodImportedDate;
/** When it happened, and who did it: `null` only when nobody knows. */
export const zodAction = { at: zodMoment, by: zodId.nullable() };

/** The parsed input, or an error naming the first key that is wrong. */
export const parseHistory = <TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
): z.output<TSchema> => {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;

  const { field, message, unknownKey } = importInputIssue(parsed.error);
  throw new ForumHistoryError(
    unknownKey ? "not_allowed" : "invalid",
    unknownKey ? `"${field}" can't be set here.` : `"${field}": ${message}`,
    { field: field || null },
  );
};

/** Refuses a plain database, and an app that doesn't have the forum. */
export const assertHistoryContext = (c: Context, tx: ContentDatabase): void => {
  // Without a transaction the locks below would end at once.
  if (!("rollback" in tx)) {
    throw new ForumHistoryError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  // Without it no timeline entry is written, and nothing would refresh pages.
  if (
    !findContentModel(
      c.get("core")?.contentModels ?? [],
      topicContent.definition.id,
    )
  ) {
    throw new ForumHistoryError(
      "plugin_missing",
      "The app's config doesn't have the Forum plugin.",
    );
  }
};

export const assertNotInFuture = (field: string, date: Date): void => {
  if (date.getTime() <= Date.now()) return;
  throw new ForumHistoryError(
    "date_in_future",
    `"${field}" is in the future.`,
    { field },
  );
};

export const assertNotBefore = (
  field: string,
  date: Date,
  { date: earliest, name }: { date: Date; name: string },
): void => {
  if (date.getTime() >= earliest.getTime()) return;
  throw new ForumHistoryError(
    "date_conflict",
    `"${field}" is earlier than ${name}.`,
    { field },
  );
};

/** Keeps the members of `ids` until the commit, and answers who exists. */
export const lockMembers = async (
  tx: ContentDatabase,
  ids: readonly (null | number)[],
): Promise<Set<number>> => {
  const wanted = [...new Set(ids)].filter(id => id !== null);
  if (wanted.length === 0) return new Set();
  const rows = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(inArray(core_users.id, wanted))
    // One order, so two imports can't wait for each other.
    .orderBy(asc(core_users.id))
    .for("key share");

  return new Set(rows.map(({ id }) => id));
};

export const assertMember = (
  members: ReadonlySet<number>,
  field: string,
  id: null | number,
): void => {
  if (id === null || members.has(id)) return;
  throw new ForumHistoryError(
    "member_unknown",
    `"${field}" names a member that does not exist. Pass \`null\` when it is not known who it was.`,
    { field, userIds: [id] },
  );
};

/** The topic, locked like an ordinary choice of its answer locks it. */
export const lockTopic = async (tx: ContentDatabase, topicId: number) => {
  const topics = topicContent.table;
  const [topic] = await tx
    .select({
      author: topics.author,
      createdAt: topics.createdAt,
      forum: topics.forum,
      status: topics.status,
      title: topics.title,
    })
    .from(topics)
    .where(eq(topics.id, topicId))
    .limit(1)
    .for("update");

  return topic ?? null;
};

/**
 * Runs the writes. A failure keeps its code and loses the row: Drizzle quotes
 * every value in its message.
 */
export const writeHistory = async <T>(write: () => Promise<T>): Promise<T> => {
  try {
    return await write();
  } catch (error) {
    throw withoutRow(error);
  }
};

/** The feed, the topic page and the poll on it were built without the change. */
export const topicMaintenance = (
  topicId: number,
): ContentHistoricalMaintenance => ({
  contentTypeId: topicContent.definition.id,
  itemId: String(topicId),
  pluginId: manifest.id,
  v: 1,
  work: ["publicReads"],
});
