import type { RichTextMedia } from "@vitnode/api/content/rich-text";

import { zodRichTextMedia } from "@vitnode/api/content/rich-text";
import { zodContentPublicPerson } from "@vitnode/core/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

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

  if (res.status !== 200) return [];

  const { items } = await res.json();

  return items;
};

export interface ForumStats {
  commentCount: number;
  /** The newest topic's first picture or video, for a cover. */
  cover: null | RichTextMedia;
  forumId: number;
  /** The newest public topic or comment, with its author. */
  lastPost: null | {
    author: ForumPerson;
    /** `null` when the newest post is the topic itself. */
    commentSlug: null | string;
    publishedAt: null | string;
    topic: { slug: string; title: string };
  };
  latestTopic: null | {
    id: number;
    publishedAt: null | string;
    slug: string;
    title: string;
  };
  topicCount: number;
}

export const zodPerson = zodContentPublicPerson.nullable().catch(null);

export type ForumPerson = z.infer<typeof zodPerson>;

const zodFeedReply = z.object({
  author: zodPerson,
  excerpt: z.string(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
});

export type FeedReply = z.infer<typeof zodFeedReply>;

export const zodFeedTopic = z.object({
  author: zodPerson,
  closed: z.boolean().catch(false),
  commentCount: z.number(),
  excerpt: z.string(),
  forum: z.number(),
  id: z.number(),
  lastActivityAt: z.string().nullable(),
  media: z.array(zodRichTextMedia),
  /** Pinned to the top of its forum; only ever set in one forum's feed. */
  pinned: z.boolean(),
  points: z.number(),
  publishedAt: z.string().nullable(),
  // The first reply and the newest ones (newest last).
  replies: z.object({
    first: zodFeedReply.nullable(),
    latest: z.array(zodFeedReply),
  }),
  slug: z.string(),
  title: z.string(),
  viewCount: z.number(),
});

export type FeedTopic = z.infer<typeof zodFeedTopic>;

export const indexBy = <TItem, TKey>(
  items: readonly TItem[],
  key: (item: TItem) => TKey,
): Map<TKey, TItem> => new Map(items.map(item => [key(item), item]));
