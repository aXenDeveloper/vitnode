import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { core_content_views } from "@vitnode/api/database/content-views";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  max,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";

import type {
  ForumFeedSolutionFilter,
  ForumFeedSort,
  ForumFeedTopWindow,
} from "@/feed-sorts";

import { defineCacheEntry } from "@/api/builders";
import {
  readForumPinGeneration,
  readForumStatsGeneration,
} from "@/api/lib/stats-cache";
import { topicContentType } from "@/content/topic";
import { commentContent } from "@/database/comments";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";

import { publicComment, publicTopic } from "./public-condition";
import { reactionPointsSubquery } from "./reaction-points";
import { solvedTopicIdsQuery } from "./solution-eligibility";
import { iso } from "./stats";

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
 * Public topics of one feed in rank order, for everybody: the route keeps
 * only the forums the viewer may read, so a restricted forum's topics never
 * leave the server. A new pin moves its forum's pin generation, so it reaches
 * that feed at once.
 */
const feedRankingCache = defineCacheEntry({
  name: "feed.ranking",
  version: 6,
  key: (
    generation: string,
    limit: number,
    bucket: number,
    sort: ForumFeedSort,
    window: ForumFeedTopWindow,
    scope: string,
    solution: string,
  ) => [generation, limit, bucket, sort, window, scope, solution],
  schema: z.array(zodRankedTopic),
  ttlSeconds: FEED_BUCKET_SECONDS * 2,
});

/**
 * Narrows a feed's candidate topics to `solved` or `unsolved` ones, with the
 * one rule every solution surface shares (`effectiveSolutionsQuery`). Forums
 * with solutions off are in neither subset.
 */
export const feedSolutionCondition = (
  db: Context["var"]["db"],
  solution: ForumFeedSolutionFilter,
  solutionForumIds: ReadonlySet<number>,
): SQL | undefined => {
  if (solution === "all") return undefined;
  if (solutionForumIds.size === 0) return sql`false`;
  const source = topicContent.table;
  const solved = solvedTopicIdsQuery(db, solutionForumIds);

  return solution === "solved"
    ? inArray(source.id, solved)
    : and(
        inArray(source.forum, [...solutionForumIds]),
        notInArray(source.id, solved),
      );
};

const rankTopics = async (
  c: Context,
  {
    forumIds,
    limit,
    prefix,
    solution,
    solutionForumIds,
    sort,
    window,
  }: FeedRankingOptions,
): Promise<RankedTopic[]> => {
  const db = c.get("db");
  const source = topicContent.table;
  const comments = commentContent.table;
  // A forum's own feed opens with its pinned topics, whatever the sort and
  // however old they are. Across every forum a pin means nothing: one forum's
  // announcement does not outrank another's topics.
  const pinsFirst = forumIds !== null;
  const windowed = (sort === "top" || sort === "views") && window !== "all";

  // Restrict both aggregates to the same eligible topics. Newest-first
  // needs no engagement data to rank, so even the candidate set is bounded.
  // Leave global, all-time aggregates alone to avoid a redundant semi-join.
  const filtered = prefix !== undefined || solution !== "all";
  const scoped = pinsFirst || windowed || filtered || sort === "new";
  const candidates = db
    .select({
      forum: source.forum,
      id: source.id,
      pinnedAt: forum_topic_pins.pinnedAt,
      publishedAt: source.publishedAt,
    })
    .from(source)
    .leftJoin(forum_topic_pins, eq(forum_topic_pins.topicId, source.id))
    .where(
      and(
        publicTopic(),
        prefix === undefined ? undefined : eq(source.prefix, prefix),
        feedSolutionCondition(db, solution, solutionForumIds),
        pinsFirst ? inArray(source.forum, forumIds) : undefined,
        windowed
          ? or(
              pinsFirst
                ? sql`${forum_topic_pins.topicId} is not null`
                : undefined,
              gte(
                source.publishedAt,
                sql`now() - cast(${TOP_WINDOW_INTERVALS[window]} as interval)`,
              ),
            )
          : undefined,
      ),
    );
  const topics = db
    .$with("feed_topics")
    .as(
      sort === "new"
        ? candidates
            .orderBy(
              ...(pinsFirst
                ? [sql`${forum_topic_pins.pinnedAt} desc nulls last`]
                : []),
              desc(source.publishedAt),
              desc(source.id),
            )
            .limit(limit)
        : candidates,
    );

  const commentStats = db
    .select({
      commentCount: count().as("comment_count"),
      lastCommentAt: max(comments.publishedAt).as("last_comment_at"),
      topicId: comments.topic,
    })
    .from(comments)
    .where(
      and(
        publicComment(),
        scoped
          ? inArray(comments.topic, db.select({ id: topics.id }).from(topics))
          : undefined,
      ),
    )
    .groupBy(comments.topic)
    .as("forum_feed_comment_stats");

  const reactionPoints = reactionPointsSubquery(
    c,
    topicContentType.id,
    "forum_feed_reaction_points",
    scoped
      ? db.select({ id: sql`cast(${topics.id} as varchar)` }).from(topics)
      : undefined,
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
  const pinned = sql<boolean>`${topics.pinnedAt} is not null`;

  const rows = await db
    .with(topics)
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
    .orderBy(
      // Newest pin on top; `desc` alone would put the unpinned (null) first.
      ...(pinsFirst ? [sql`${topics.pinnedAt} desc nulls last`] : []),
      ...order,
      desc(topics.id),
    )
    .limit(limit);

  return rows.map(row => ({
    ...row,
    lastActivityAt: iso(row.lastActivityAt),
  }));
};

/**
 * The forums of one feed with the pin generation of each: a pin in a subforum
 * also reorders its parent's feed. Hashed, because a key part has a length cap
 * that a forum with many subforums would exceed.
 */
const feedScopeKey = async (
  c: Context,
  forumIds: null | number[],
): Promise<string> => {
  if (forumIds === null) return "all";
  const pins = await Promise.all(
    forumIds.map(async id => `${id}:${await readForumPinGeneration(c, id)}`),
  );

  return createHash("sha256").update(pins.join(",")).digest("base64url");
};

interface FeedRankingOptions {
  forumIds: null | number[];
  limit: number;
  /** Only topics with this prefix. */
  prefix?: number;
  /** Applied before ranking and paging; see `ForumFeedSolutionFilter`. */
  solution: ForumFeedSolutionFilter;
  /** The forums that take solutions, resolved for this request. */
  solutionForumIds: ReadonlySet<number>;
  sort: ForumFeedSort;
  window: ForumFeedTopWindow;
}

/** The ranked topics of one feed, cached for everybody (see {@link feedRankingCache}). */
export const loadFeedRanking = async (
  c: Context,
  options: FeedRankingOptions,
): Promise<RankedTopic[]> => {
  const [generation, scope] = await Promise.all([
    readForumStatsGeneration(c),
    feedScopeKey(c, options.forumIds),
  ]);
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
      options.limit,
      bucket,
      options.sort,
      window,
      options.prefix !== undefined ? `${scope}:${options.prefix}` : scope,
      // A forum turning solutions on or off changes both subsets at once.
      options.solution === "all"
        ? "all"
        : `${options.solution}:${createHash("sha256")
            .update(
              [...options.solutionForumIds].sort((a, b) => a - b).join(","),
            )
            .digest("base64url")}`,
    )
    .remember(async () => await rankTopics(c, { ...options, window }));
};
