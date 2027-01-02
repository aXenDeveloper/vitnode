import { z } from "@hono/zod-openapi";
import {
  CONTENT_SERIAL_MAX,
  zodContentPublicAttribution,
  zodContentPublicPerson,
  zodContentTagSummary,
} from "@vitnode/api/content";
import {
  richTextExcerpt,
  richTextMediaOf,
  zodRichTextMedia,
} from "@vitnode/api/content/rich-text";
import { setPageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { loadPollTopicIds } from "@/api/polls/service";
import {
  findPrefixIdBySlug,
  loadPrefixLabels,
  PREFIXES_CACHE_TAG,
} from "@/api/prefixes/labels";
import { PREFIX_SLUG_MAX, zodPrefixLabel } from "@/content/prefix";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import { TOPIC_EXCERPT_LENGTH } from "@/feed-excerpts";
import {
  FORUM_FEED_DEFAULT_SOLUTION_FILTER,
  FORUM_FEED_DEFAULT_SORT,
  FORUM_FEED_DEFAULT_TOP_WINDOW,
  FORUM_FEED_MAX_PAGES,
  FORUM_FEED_PAGE_SIZE,
  FORUM_FEED_SOLUTION_FILTERS,
  FORUM_FEED_SORTS,
  FORUM_FEED_TOP_WINDOWS,
} from "@/feed-sorts";

import { feedSolutionCondition, loadFeedRanking } from "../lib/feed";
import { feedRankingLimit } from "../lib/feed-limit";
import { loadReplies, zodTopicReplies } from "../lib/feed-replies";
import {
  feedForumIds,
  forumReadError,
  forumReadErrors,
} from "../lib/feed-scope";
import { json } from "../lib/json-response";
import { publicTopic } from "../lib/public-condition";
import {
  loadEffectiveSolutions,
  solutionForumIds,
} from "../lib/solution-eligibility";
import { forumStatsHeaders, iso } from "../lib/stats";
import { readableForumIds } from "./list-forum-stats.route";

/** Pictures and videos a card previews, like a post with a photo grid. */
const MEDIA_LIMIT = 4;

/**
 * One page of a topic feed - every forum the viewer may read, or one forum -
 * ranked `hot`, `new`, `active`, `top` or `views`. One forum's feed opens with
 * its pinned topics. Each topic comes with a plain-text excerpt of its body, up
 * to four of its pictures and YouTube videos, its points from reactions, its
 * view count, its public comment stats and a preview of its replies: the first
 * one and the two newest.
 */
export const forumFeedRoute = buildRoute({
  route: {
    method: "get",
    path: "/feed",
    description:
      "One page of public topics across every readable forum, or one forum, ranked hot, new, active, top or most viewed",
    request: {
      query: z.object({
        forumId: z.coerce
          .number()
          .int()
          .positive()
          .max(CONTENT_SERIAL_MAX)
          .optional()
          .openapi({
            description: "Only this forum's topics. Omit for every forum.",
            example: 1,
          }),
        children: z
          .literal("1")
          .optional()
          .openapi({ description: "Include direct subforums of forumId." }),
        latestOnly: z.literal("1").optional().openapi({
          description:
            "Return only the first page of newest readable ids for live feed reconciliation.",
        }),
        limit: z.coerce
          .number()
          .int()
          .min(1)
          .max(FORUM_FEED_PAGE_SIZE)
          .optional()
          .openapi({
            description: `Topics per page, ${FORUM_FEED_PAGE_SIZE} by default.`,
          }),
        page: z.coerce
          .number()
          .int()
          .min(1)
          .max(FORUM_FEED_MAX_PAGES)
          .default(1),
        prefix: z
          .string()
          .trim()
          .min(1)
          .max(PREFIX_SLUG_MAX)
          .optional()
          .openapi({
            description:
              "Only topics with this prefix, by its slug. An earlier slug works too.",
            example: "question",
          }),
        solution: z
          .enum(FORUM_FEED_SOLUTION_FILTERS)
          .default(FORUM_FEED_DEFAULT_SOLUTION_FILTER)
          .openapi({
            description:
              "Only topics with a public solution (`solved`), or without one in forums that take solutions (`unsolved`). Applied before ranking and paging.",
          }),
        sort: z.enum(FORUM_FEED_SORTS).default(FORUM_FEED_DEFAULT_SORT),
        t: z
          .enum(FORUM_FEED_TOP_WINDOWS)
          .default(FORUM_FEED_DEFAULT_TOP_WINDOW)
          .openapi({ description: "How far back `top` and `views` look." }),
      }),
    },
    responses: {
      200: json(
        z.object({
          latestIds: z.array(z.number()).optional(),
          items: z.array(
            z.object({
              author: zodContentPublicPerson.nullable(),
              /** Who wrote it, when it has no account; see `author`. */
              authorAttribution: zodContentPublicAttribution.nullable(),
              /** Closed to new comments. */
              closed: z.boolean(),
              commentCount: z.number(),
              excerpt: z.string(),
              forum: z.number(),
              id: z.number(),
              lastActivityAt: z.string().nullable(),
              media: z.array(zodRichTextMedia),
              /** Pinned to the top of the forum; only in one forum's feed. */
              pinned: z.boolean(),
              /** Has a poll its readers see. */
              poll: z.boolean(),
              points: z.number(),
              prefix: zodPrefixLabel.nullable(),
              publishedAt: z.string().nullable(),
              /** The first reply, and the newest ones (newest last). */
              replies: zodTopicReplies,
              slug: z.string(),
              /** Has a public solution; see the `solution` filter. */
              solved: z.boolean(),
              /** The topic's active tags, for its chips. */
              tags: z.array(zodContentTagSummary),
              title: z.string(),
              viewCount: z.number(),
            }),
          ),
          /**
           * Whether any forum of this feed the viewer may read takes
           * solutions - when the Solved and Unsolved filters mean anything.
           */
          solutions: z.boolean(),
          pageInfo: z.object({
            hasNextPage: z.boolean(),
            page: z.number(),
          }),
        }),
        "A page of ranked topics",
      ),
      ...forumReadErrors,
    },
  },
  handler: async c => {
    const {
      children,
      forumId,
      latestOnly,
      limit = FORUM_FEED_PAGE_SIZE,
      page,
      prefix: prefixSlug,
      solution,
      sort,
      t,
    } = c.req.valid("query");
    setPageCacheTags(c, [PREFIXES_CACHE_TAG]);
    // No prefix has id 0, so an unknown slug finds no topics.
    const prefix = prefixSlug
      ? ((await findPrefixIdBySlug(c.get("db"), prefixSlug)) ?? 0)
      : undefined;
    const service = topicContent.publicService?.(c);
    if (!service?.findManyByIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    if (forumId !== undefined) {
      const error = await forumReadError(c, forumId);
      if (error) return error;
    }

    const [forumIds, allowed, solutionForums] = await Promise.all([
      forumId === undefined
        ? null
        : children
          ? feedForumIds(c, forumId)
          : [forumId],
      readableForumIds(c),
      solutionForumIds(c),
    ]);
    const scope = forumIds ? new Set(forumIds) : null;
    const solutions = [...solutionForums].some(
      id => (!scope || scope.has(id)) && (!allowed || allowed.has(id)),
    );
    // The live feed needs a baseline of ids, not another full page of cards,
    // reply previews and authors. Apply the same forum and publication filters.
    const topics = topicContent.table;
    const latest =
      (latestOnly || (page === 1 && sort !== "new")) && allowed?.size !== 0
        ? c
            .get("db")
            .select({ id: topics.id })
            .from(topics)
            .leftJoin(forum_topic_pins, eq(forum_topic_pins.topicId, topics.id))
            .where(
              and(
                publicTopic(),
                prefix === undefined ? undefined : eq(topics.prefix, prefix),
                feedSolutionCondition(c.get("db"), solution, solutionForums),
                forumIds ? inArray(topics.forum, forumIds) : undefined,
                allowed ? inArray(topics.forum, [...allowed]) : undefined,
              ),
            )
            .orderBy(
              ...(forumIds
                ? [sql`${forum_topic_pins.pinnedAt} desc nulls last`]
                : []),
              desc(topics.publishedAt),
              desc(topics.id),
            )
            .limit(FORUM_FEED_PAGE_SIZE)
        : undefined;
    if (latestOnly) {
      const current = await latest;
      return c.json(
        {
          latestIds: current?.map(row => row.id) ?? [],
          items: [],
          pageInfo: { page: 1, hasNextPage: false },
          solutions,
        },
        200,
        { "Cache-Control": "private, no-store" },
      );
    }
    const ranking = async () => {
      if (allowed?.size === 0) return [];
      const ranked = await loadFeedRanking(c, {
        forumIds,
        limit: feedRankingLimit(page, forumIds, allowed),
        prefix,
        solution,
        solutionForumIds: solutionForums,
        sort,
        window: t,
      });

      return allowed ? ranked.filter(item => allowed.has(item.forum)) : ranked;
    };
    const [visible, headers, newest] = await Promise.all([
      ranking(),
      forumStatsHeaders(c),
      latest,
    ]);
    const start = (page - 1) * limit;
    const slice = visible.slice(start, start + limit);
    const ids = slice.map(item => item.id);

    // The ranking is a minute old at most; the rows are read now, with the
    // viewer's access, so a topic hidden since then simply drops out.
    // One read for the whole page's Solved badges, by the same rule as the
    // filter above, and one for its Poll badges.
    const [found, replies, solved, polls] = await Promise.all([
      service.findManyByIds(ids),
      loadReplies(c, ids),
      loadEffectiveSolutions(c, ids),
      loadPollTopicIds(c.get("db"), ids),
    ]);
    const rows = new Map(found.map(row => [row.id, row]));
    const labels = await loadPrefixLabels(
      c.get("db"),
      found.map(row => row.prefix),
    );

    return c.json(
      {
        ...(page === 1
          ? {
              latestIds:
                newest?.map(row => row.id) ?? ids.filter(id => rows.has(id)),
            }
          : {}),
        items: slice.flatMap(item => {
          const row = rows.get(item.id);
          if (
            !row ||
            row.forum !== item.forum ||
            (prefix !== undefined && row.prefix !== prefix)
          )
            return [];

          return [
            {
              author: row.author,
              authorAttribution: row.authorAttribution,
              closed: row.closedAt !== null,
              commentCount: item.commentCount,
              excerpt: richTextExcerpt(row.body, TOPIC_EXCERPT_LENGTH),
              forum: row.forum,
              id: row.id,
              lastActivityAt: item.lastActivityAt,
              media: richTextMediaOf(row.body, { limit: MEDIA_LIMIT }),
              pinned: item.pinned,
              poll: polls.has(row.id),
              points: item.points,
              prefix: labels.get(row.prefix ?? 0) ?? null,
              publishedAt: iso(row.publishedAt),
              replies: replies.get(row.id) ?? { first: null, latest: [] },
              slug: row.slug,
              solved: solved.has(row.id),
              tags: row.tags,
              title: row.title,
              viewCount: item.viewCount,
            },
          ];
        }),
        pageInfo: {
          hasNextPage: visible.length > start + limit,
          page,
        },
        solutions,
      },
      200,
      headers,
    );
  },
});
