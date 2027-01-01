import type { RichTextMedia } from "@vitnode/api/content/rich-text";

import { zodContentPublicAttribution } from "@vitnode/api/content/public-attribution";
import { zodRichTextMedia } from "@vitnode/api/content/rich-text";
import { zodContentTagSummary } from "@vitnode/api/content/tags/schema";
import { zodContentPublicPerson } from "@vitnode/core/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

import { zodPrefixLabel } from "@/content/prefix";
import { manifest } from "@/manifest.gen";

export const fetchForums = async (locale: string) => {
  const res = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "content/forums",
    path: "/",
    args: { query: { locale } },
  });

  if (res.status !== 200) throw new Error("Loading the forums failed.");

  const { items } = await res.json();

  return items;
};

export type Forum = Awaited<ReturnType<typeof fetchForums>>[number];

export const fetchForumStats = async (
  read = fetcher,
): Promise<ForumStats[]> => {
  const res = await read({
    plugin: manifest.id,
    method: "get",
    module: "forum",
    path: "/stats/forums",
  });

  if (res.status !== 200) throw new Error("Loading the forum counts failed.");

  const { items } = await res.json();

  return items;
};

export interface ForumStats {
  commentCount: number;
  /** A recent public topic's picture or video thumbnail. */
  cover: null | RichTextMedia;
  forumId: number;
  /** The newest public topic or comment, with its author. */
  lastPost: null | {
    author: ForumPerson;
    authorAttribution: ForumAttribution;
    /** `null` when the newest post is the topic itself. */
    commentSlug: null | string;
    publishedAt: null | string;
    topic: { id: number; slug: string; title: string };
  };
  latestTopic: null | {
    id: number;
    publishedAt: null | string;
    slug: string;
    title: string;
  };
  topicCount: number;
}

/** Use the newest topic date to rank branches with covers. Last-post links
 * have their own title and slug, which may refer to a different topic. */
export const forumTreeStats = ({
  commentCount,
  cover,
  forumId,
  lastPost,
  latestTopic,
  topicCount,
}: ForumStats) => ({
  commentCount,
  cover,
  forumId,
  lastPost,
  latestTopic:
    cover && latestTopic ? { publishedAt: latestTopic.publishedAt } : null,
  topicCount,
});

export type ForumTreeStats = ReturnType<typeof forumTreeStats>;

/** A to-one relation as the public API projects it: `{ id }`, read as the bare id. */
export const zodRelationId = z
  .object({ id: z.number() })
  .transform(relation => relation.id);

export const zodPerson = zodContentPublicPerson.nullable().catch(null);

export type ForumPerson = z.infer<typeof zodPerson>;

/** Who wrote a post that has no account; `null` beside every other one. */
export const zodAttribution = zodContentPublicAttribution
  .nullable()
  .catch(null);

export type ForumAttribution = z.infer<typeof zodAttribution>;

const zodFeedReply = z.object({
  author: zodPerson,
  authorAttribution: zodAttribution,
  excerpt: z.string(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
});

export type FeedReply = z.infer<typeof zodFeedReply>;

export const zodFeedTopic = z.object({
  author: zodPerson,
  authorAttribution: zodAttribution,
  closed: z.boolean().catch(false),
  commentCount: z.number(),
  excerpt: z.string(),
  forum: z.number(),
  id: z.number(),
  lastActivityAt: z.string().nullable(),
  media: z.array(zodRichTextMedia),
  /** Pinned to the top of its forum; only ever set in one forum's feed. */
  pinned: z.boolean(),
  /** Has a poll its readers see. */
  poll: z.boolean().catch(false),
  points: z.number(),
  publishedAt: z.string().nullable(),
  // The first reply and the newest ones (newest last).
  replies: z.object({
    first: zodFeedReply.nullable(),
    latest: z.array(zodFeedReply),
  }),
  slug: z.string(),
  /** Has a public solution. */
  solved: z.boolean().catch(false),
  prefix: zodPrefixLabel.nullable().catch(null),
  tags: z.array(zodContentTagSummary).catch([]),
  title: z.string(),
  viewCount: z.number(),
});

export type FeedTopic = z.infer<typeof zodFeedTopic>;

export const indexBy = <TItem, TKey>(
  items: readonly TItem[],
  key: (item: TItem) => TKey,
): Map<TKey, TItem> => {
  const index = new Map<TKey, TItem>();
  for (const item of items) index.set(key(item), item);

  return index;
};
