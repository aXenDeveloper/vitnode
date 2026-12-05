import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { zodContentPublicPerson } from "@vitnode/api/content";
import { richTextToPlainText } from "@vitnode/api/content/rich-text";
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { commentContent } from "@/database/comments";

import { publicComment } from "./public-condition";
import { iso } from "./stats";

const EXCERPT_LENGTH = 280;
const REPLY_EXCERPT_LENGTH = 200;
/** Newest replies a card previews when a reader comes back to a topic. */
const LATEST_REPLIES = 2;

export const excerptOf = (
  body: Parameters<typeof richTextToPlainText>[0],
  length = EXCERPT_LENGTH,
): string => {
  const text = richTextToPlainText(body).replaceAll(/\s+/g, " ").trim();
  if (text.length <= length) return text;

  const cut = text.slice(0, length);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > length / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const zodFeedReply = z.object({
  author: zodContentPublicPerson.nullable(),
  excerpt: z.string(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
});

type FeedReply = z.infer<typeof zodFeedReply>;

/** The `replies` field of a feed item: first reply and newest ones. */
export const zodTopicReplies = z.object({
  first: zodFeedReply.nullable(),
  /** Newest last, as a conversation reads. */
  latest: z.array(zodFeedReply),
});

type TopicReplies = z.infer<typeof zodTopicReplies>;

/**
 * Each topic's first public comment and its newest ones, read with the
 * viewer's access - what a feed card previews.
 */
export const loadReplies = async (
  c: Context,
  topicIds: number[],
): Promise<Map<number, TopicReplies>> => {
  const service = commentContent.publicService?.(c);
  if (!service?.findManyByIds) {
    throw new HTTPException(500, { message: "Comments have no public API." });
  }
  const result = new Map<number, TopicReplies>();
  if (topicIds.length === 0) return result;

  const db = c.get("db");
  const comments = commentContent.table;
  const ranked = db
    .select({
      firstRank:
        sql<number>`row_number() over (partition by ${comments.topic} order by ${comments.publishedAt} asc, ${comments.id} asc)::int`.as(
          "first_rank",
        ),
      id: comments.id,
      lastRank:
        sql<number>`row_number() over (partition by ${comments.topic} order by ${comments.publishedAt} desc, ${comments.id} desc)::int`.as(
          "last_rank",
        ),
      topic: comments.topic,
    })
    .from(comments)
    .where(and(inArray(comments.topic, topicIds), publicComment()))
    .as("forum_feed_replies");
  const picked = await db
    .select({
      firstRank: ranked.firstRank,
      id: ranked.id,
      lastRank: ranked.lastRank,
      topic: ranked.topic,
    })
    .from(ranked)
    .where(or(eq(ranked.firstRank, 1), lte(ranked.lastRank, LATEST_REPLIES)));

  const rows = new Map(
    (await service.findManyByIds(picked.map(item => item.id))).map(row => [
      row.id,
      row,
    ]),
  );
  const replyOf = (id: number): FeedReply | null => {
    const row = rows.get(id);
    if (!row) return null;

    return {
      author: row.author,
      excerpt: excerptOf(row.body, REPLY_EXCERPT_LENGTH),
      id: row.id,
      publishedAt: iso(row.publishedAt),
      slug: row.slug,
    };
  };

  // Rank 2 (older) before rank 1 (newest).
  const byNewestLast = picked.toSorted((a, b) => b.lastRank - a.lastRank);
  for (const item of byNewestLast) {
    const reply = replyOf(item.id);
    if (!reply) continue;
    const entry = result.get(item.topic) ?? { first: null, latest: [] };
    if (item.firstRank === 1) entry.first = reply;
    if (item.lastRank <= LATEST_REPLIES) entry.latest.push(reply);
    result.set(item.topic, entry);
  }

  return result;
};
