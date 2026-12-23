import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  zodContentPublicAttribution,
  zodContentPublicPerson,
} from "@vitnode/api/content";
import { richTextPreview } from "@vitnode/api/content/rich-text";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";

import { publicComment } from "./public-condition";
import { iso } from "./stats";

const EXCERPT_LENGTH = 280;
const REPLY_EXCERPT_LENGTH = 200;
/** Newest replies a card previews when a reader comes back to a topic. */
const LATEST_REPLIES = 2;

export const excerptOf = (
  body: Parameters<typeof richTextPreview>[0],
  length = EXCERPT_LENGTH,
): string => {
  const text = richTextPreview(body, length + 1);
  if (text.length <= length) return text;

  const cut = text.slice(0, length);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > length / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const zodFeedReply = z.object({
  author: zodContentPublicPerson.nullable(),
  authorAttribution: zodContentPublicAttribution.nullable(),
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
  const topics = topicContent.table;
  // Two bounded index scans per topic in a single statement. The two scans
  // intentionally overlap on short threads (the first can also be the latest).
  const condition = and(eq(comments.topic, topics.id), publicComment());
  const first = db
    .select({ id: comments.id })
    .from(comments)
    .where(condition)
    .orderBy(asc(comments.publishedAt), asc(comments.id))
    .limit(1)
    .as("first_reply");
  const latest = db
    .select({ id: comments.id, publishedAt: comments.publishedAt })
    .from(comments)
    .where(condition)
    .orderBy(desc(comments.publishedAt), desc(comments.id))
    .limit(LATEST_REPLIES)
    .as("latest_reply");
  const picked = await db
    .select({ firstId: first.id, id: latest.id, topic: topics.id })
    .from(topics)
    .innerJoinLateral(first, sql`true`)
    .innerJoinLateral(latest, sql`true`)
    .where(inArray(topics.id, topicIds))
    .orderBy(asc(latest.publishedAt), asc(latest.id));
  if (picked.length === 0) return result;

  const ids = new Set(picked.flatMap(item => [item.firstId, item.id]));
  const rows = new Map(
    (await service.findManyByIds([...ids])).map(row => [row.id, row]),
  );
  const replyOf = (id: number): FeedReply | null => {
    const row = rows.get(id);
    if (!row) return null;

    return {
      author: row.author,
      authorAttribution: row.authorAttribution,
      excerpt: excerptOf(row.body, REPLY_EXCERPT_LENGTH),
      id: row.id,
      publishedAt: iso(row.publishedAt),
      slug: row.slug,
    };
  };

  for (const item of picked) {
    const entry = result.get(item.topic) ?? {
      first: replyOf(item.firstId),
      latest: [],
    };
    const reply = item.firstId === item.id ? entry.first : replyOf(item.id);
    if (reply) entry.latest.push(reply);
    if (entry.first || entry.latest.length > 0) result.set(item.topic, entry);
  }

  return result;
};
