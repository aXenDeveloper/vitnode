import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { core_content_views } from "@vitnode/api/database/content-views";
import { and, count, desc, eq, gte, inArray, max, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { ForumFeedSort, ForumFeedTopWindow } from "@/feed-sorts";

import { defineCacheEntry } from "@/api/builders";
import { readForumStatsGeneration } from "@/api/lib/stats-cache";
import { topicContentType } from "@/content/topic";
import { commentContent } from "@/database/comments";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import { FORUM_FEED_MAX_PAGES, FORUM_FEED_PAGE_SIZE } from "@/feed-sorts";

import { publicComment, publicTopic } from "./public-condition";
import { reactionPointsSubquery } from "./reaction-points";
import { iso } from "./stats";

const FORUM_FEED_MAX_RANKED = FORUM_FEED_MAX_PAGES * FORUM_FEED_PAGE_SIZE;

/**
 * Reactions and views are not forum writes, so they do not move the stats
 * generation. Rankings are cut into one-minute buckets instead: a new reaction
 * or view (and the `hot` decay) reaches the feed within a minute, a new topic
 * or comment at once.
 */
const FEED_BUCKET_SECONDS = 60;

/** Reddit's hot decay: ten times the engagement is worth 12.5 hours of age. */
const HOT_DECAY_SECONDS = 45_000;

/**
 * How many views weigh as much as one point or one comment in `hot`: reading
 * is far cheaper than reacting or replying, so views only nudge the ranking.
 */
const HOT_VIEWS_PER_POINT = 20;

const TOP_WINDOW_INTERVALS: Record<
  Exclude<ForumFeedTopWindow, "all">,
  string
> = {
  day: "1 day",
  week: "7 days",
  month: "1 month",
  year: "1 year",
};

const zodRankedTopic = z.object({
  commentCount: z.number().int(),
  forum: z.number().int(),
  id: z.number().int(),
  lastActivityAt: z.iso.datetime().nullable(),
  /** Pinned to the top of the forum; only ever set in one forum's feed. */
  pinned: z.boolean(),
  points: z.number().int(),
  viewCount: z.number().int(),
});

type RankedTopic = z.infer<typeof zodRankedTopic>;

/**
 * Every public topic of one feed in rank order, for everybody: the route keeps
 * only the forums the viewer may read, so a restricted forum's topics never
 * leave the server. Pinning a topic moves the stats generation, so it reaches
 * the feed at once.
 */
const feedRankingCache = defineCacheEntry({
  name: "feed.ranking",
  version: 5,
  key: (
    generation: string,
    bucket: number,
    sort: ForumFeedSort,
    window: ForumFeedTopWindow,
    scope: string,
  ) => [generation, bucket, sort, window, scope],
  schema: z.array(zodRankedTopic),
  ttlSeconds: FEED_BUCKET_SECONDS * 2,
});

const rankTopics = async (
  c: Context,
  {
    forumIds,
    sort,
    window,
  }: {
    forumIds: null | number[];
    sort: ForumFeedSort;
    window: ForumFeedTopWindow;
  },
): Promise<RankedTopic[]> => {
  const db = c.get("db");
  const topics = topicContent.table;
  const comments = commentContent.table;

  const commentStats = db
    .select({
      commentCount: count().as("comment_count"),
      lastCommentAt: max(comments.publishedAt).as("last_comment_at"),
      topicId: comments.topic,
    })
    .from(comments)
    .where(publicComment())
    .groupBy(comments.topic)
    .as("forum_feed_comment_stats");

  const reactionPoints = reactionPointsSubquery(
    c,
    topicContentType.id,
    "forum_feed_reaction_points",
  );

  const commentCount = sql<number>`coalesce(${commentStats.commentCount}, 0)::int`;
  const points = sql<number>`coalesce(${reactionPoints.points}, 0)::int`;
  const viewCount = sql<number>`coalesce(${core_content_views.count}, 0)::int`;
  // `greatest` skips nulls: a topic without comments was last active when it
  // was published.
  const lastActivityAt = sql<
    Date | null | string
  >`greatest(${topics.publishedAt}, ${commentStats.lastCommentAt})`;
  const engagement = sql`(${points} + ${commentCount} + ${viewCount}::float8 / ${HOT_VIEWS_PER_POINT})`;
  const hot = sql`sign(${engagement}) * log(greatest(abs(${engagement}), 1)) + extract(epoch from ${topics.publishedAt}) / ${HOT_DECAY_SECONDS}`;

  const order: SQL[] = {
    active: [desc(lastActivityAt)],
    hot: [desc(hot)],
    new: [desc(topics.publishedAt)],
    top: [desc(points), desc(commentCount), desc(topics.publishedAt)],
    views: [desc(viewCount), desc(points), desc(topics.publishedAt)],
  }[sort];
  const windowed = sort === "top" || sort === "views";
  // A forum's own feed opens with its pinned topics, whatever the sort and
  // however old they are. Across every forum a pin means nothing: one forum's
  // announcement does not outrank another's topics.
  const pinsFirst = forumIds !== null;
  const pinned = sql<boolean>`${forum_topic_pins.topicId} is not null`;

  const rows = await db
    .select({
      commentCount,
      forum: topics.forum,
      id: topics.id,
      lastActivityAt,
      pinned: pinsFirst ? pinned : sql<boolean>`false`,
      points,
      viewCount,
    })
    .from(topics)
    .leftJoin(commentStats, eq(commentStats.topicId, topics.id))
    .leftJoin(forum_topic_pins, eq(forum_topic_pins.topicId, topics.id))
    .leftJoin(
      reactionPoints,
      eq(reactionPoints.targetId, sql`cast(${topics.id} as varchar)`),
    )
    .leftJoin(
      core_content_views,
      and(
        eq(core_content_views.contentTypeId, topicContentType.id),
        eq(core_content_views.itemId, sql`cast(${topics.id} as varchar)`),
      ),
    )
    .where(
      and(
        publicTopic(),
        forumIds === null ? undefined : inArray(topics.forum, forumIds),
        windowed && window !== "all"
          ? or(
              pinsFirst ? pinned : undefined,
              gte(
                topics.publishedAt,
                sql`now() - cast(${TOP_WINDOW_INTERVALS[window]} as interval)`,
              ),
            )
          : undefined,
      ),
    )
    .orderBy(
      // Newest pin on top; `desc` alone would put the unpinned (null) first.
      ...(pinsFirst ? [sql`${forum_topic_pins.pinnedAt} desc nulls last`] : []),
      ...order,
      desc(topics.id),
    )
    .limit(FORUM_FEED_MAX_RANKED);

  return rows.map(row => ({
    commentCount: row.commentCount,
    forum: row.forum,
    id: row.id,
    lastActivityAt: iso(row.lastActivityAt),
    pinned: row.pinned,
    points: row.points,
    viewCount: row.viewCount,
  }));
};

/** The ranked topics of one feed, cached for everybody (see {@link feedRankingCache}). */
export const loadFeedRanking = async (
  c: Context,
  options: {
    forumIds: null | number[];
    sort: ForumFeedSort;
    window: ForumFeedTopWindow;
  },
): Promise<RankedTopic[]> => {
  const generation = await readForumStatsGeneration(c);
  const bucket = Math.floor(Date.now() / 1000 / FEED_BUCKET_SECONDS);
  // `window` only shapes `top` and `views`; folding it away keeps one entry per
  // sort.
  const window =
    options.sort === "top" || options.sort === "views" ? options.window : "all";

  return await c
    .get("cache")
    .entry(
      feedRankingCache,
      generation,
      bucket,
      options.sort,
      window,
      options.forumIds?.join(",") ?? "all",
    )
    .remember(async () => await rankTopics(c, { ...options, window }));
};
