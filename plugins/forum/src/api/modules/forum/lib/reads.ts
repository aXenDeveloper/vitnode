import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import { and, count, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { commentContent } from "@/database/comments";
import { forum_read_markers, forum_topic_reads } from "@/database/reads";
import { topicContent } from "@/database/topics";

import { publicComment } from "./public-condition";

/** Most topics one read-state request may name: four feed pages. */
const FORUM_READS_MAX_IDS = 100;

export const zodTopicIds = z
  .array(z.number().int().positive().max(CONTENT_SERIAL_MAX))
  .min(1)
  .max(FORUM_READS_MAX_IDS);

export const parseTopicIds = (ids: string) => {
  const parsed = zodTopicIds.safeParse(ids.split(",").map(Number));
  if (!parsed.success)
    throw new HTTPException(400, { message: "Invalid topic ids." });
  return parsed.data;
};

/** The `ids` query of a route taking topic ids; parse it with {@link zodTopicIds}. */
export const zodTopicIdsQuery = z.object({
  ids: z
    .string()
    .regex(/^\d{1,10}(,\d{1,10})*$/)
    .openapi({
      description: "Comma-separated topic ids",
      example: "1,2",
    }),
});

/**
 * How many of each topic's public comments the member has read, for the
 * topics in `ids` they have read at all: their own read of the topic, or -
 * for a topic published before their "mark all read" - the comments published
 * up to that mark, whichever is more. Topics left out are unread.
 */
export const loadReadCounts = async (
  c: Context,
  userId: number,
  ids: readonly number[],
): Promise<Map<number, number>> => {
  const result = new Map<number, number>();
  if (ids.length === 0) return result;

  const db = c.get("db");
  const [rows, [marker]] = await Promise.all([
    db
      .select({
        commentCount: forum_topic_reads.commentCount,
        topicId: forum_topic_reads.topicId,
      })
      .from(forum_topic_reads)
      .where(
        and(
          eq(forum_topic_reads.userId, userId),
          inArray(forum_topic_reads.topicId, [...ids]),
        ),
      ),
    db
      .select({ allReadAt: forum_read_markers.allReadAt })
      .from(forum_read_markers)
      .where(eq(forum_read_markers.userId, userId))
      .limit(1),
  ]);

  for (const row of rows) result.set(row.topicId, row.commentCount);
  if (!marker) return result;

  const topics = topicContent.table;
  const comments = commentContent.table;
  const marked = await db
    .select({
      before: sql<number>`(count(${comments.id}) filter (where ${lte(comments.publishedAt, marker.allReadAt)}))::int`,
      id: topics.id,
    })
    .from(topics)
    .leftJoin(comments, and(eq(comments.topic, topics.id), publicComment()))
    .where(
      and(
        inArray(topics.id, [...ids]),
        lte(topics.publishedAt, marker.allReadAt),
      ),
    )
    .groupBy(topics.id);

  for (const row of marked) {
    result.set(row.id, Math.max(result.get(row.id) ?? 0, row.before));
  }

  return result;
};

/**
 * When the member last read one topic: their own read of it, or their "mark
 * all read" when that is later or the topic was published before it. `null`
 * for a topic they have never read.
 */
export const loadLastReadAt = async (
  c: Context,
  userId: number,
  topicId: number,
): Promise<Date | null> => {
  const db = c.get("db");
  const topics = topicContent.table;
  const [[row], [marker]] = await Promise.all([
    db
      .select({ readAt: forum_topic_reads.readAt })
      .from(forum_topic_reads)
      .where(
        and(
          eq(forum_topic_reads.userId, userId),
          eq(forum_topic_reads.topicId, topicId),
        ),
      )
      .limit(1),
    db
      .select({
        allReadAt: forum_read_markers.allReadAt,
        topicPublishedAt: topics.publishedAt,
      })
      .from(forum_read_markers)
      .leftJoin(topics, eq(topics.id, topicId))
      .where(eq(forum_read_markers.userId, userId))
      .limit(1),
  ]);

  if (row) {
    return marker && marker.allReadAt > row.readAt
      ? marker.allReadAt
      : row.readAt;
  }
  if (marker?.topicPublishedAt && marker.topicPublishedAt <= marker.allReadAt) {
    return marker.allReadAt;
  }

  return null;
};

/**
 * Earliest public reply by someone else, only after the parent was cleared
 * for this member. Use whole milliseconds like the client unread separator.
 * The topic, publishedAt, id index also handles ties between imports.
 */
export const loadFirstUnreadSlug = async (
  c: Context,
  userId: number,
  topicId: number,
  readAt: Date,
): Promise<null | string> => {
  const comments = commentContent.table;
  const after = new Date(readAt.getTime() + 1);
  const [first] = await c
    .get("db")
    .select({ slug: comments.slug })
    .from(comments)
    .where(
      and(
        eq(comments.topic, topicId),
        gte(comments.publishedAt, after),
        sql`${comments.author} is distinct from ${userId}`,
        publicComment(),
      ),
    )
    .orderBy(comments.publishedAt, comments.id)
    .limit(1);

  return first?.slug ?? null;
};

/** Public comment count per topic, counted now (not from a cache). */
export const countPublicComments = async (
  c: Context,
  ids: readonly number[],
): Promise<Map<number, number>> => {
  if (ids.length === 0) return new Map();
  const comments = commentContent.table;
  const rows = await c
    .get("db")
    .select({ topicId: comments.topic, value: count() })
    .from(comments)
    .where(and(inArray(comments.topic, [...ids]), publicComment()))
    .groupBy(comments.topic);

  return new Map(rows.map(row => [row.topicId, row.value]));
};
