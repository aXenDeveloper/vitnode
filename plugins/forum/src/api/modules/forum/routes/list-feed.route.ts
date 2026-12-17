import { z } from "@hono/zod-openapi";
import {
  CONTENT_ACCESS_REQUIRED_CODE,
  zodContentPublicPerson,
} from "@vitnode/api/content";
import {
  richTextMediaOf,
  zodRichTextMedia,
} from "@vitnode/api/content/rich-text";
import { createContentAccess } from "@vitnode/api/content/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forumContainers } from "@/content/forums";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import {
  FORUM_FEED_DEFAULT_SORT,
  FORUM_FEED_DEFAULT_TOP_WINDOW,
  FORUM_FEED_MAX_PAGES,
  FORUM_FEED_PAGE_SIZE,
  FORUM_FEED_SORTS,
  FORUM_FEED_TOP_WINDOWS,
} from "@/feed-sorts";

import { loadFeedRanking } from "../lib/feed";
import { feedRankingLimit } from "../lib/feed-limit";
import { excerptOf, loadReplies, zodTopicReplies } from "../lib/feed-replies";
import { feedForumIds } from "../lib/feed-scope";
import { publicTopic } from "../lib/public-condition";
import { forumStatsHeaders, iso } from "../lib/stats";
import { readableForumIds } from "./list-forum-stats.route";

/** Pictures and videos a card previews, like a post with a photo grid. */
const MEDIA_LIMIT = 4;

/**
 * One page of a topic feed - every forum the viewer may read, or one forum -
 * ranked `hot`, `new`, `active` or `top`. One forum's feed opens with its
 * pinned topics. Each topic comes with a plain-text
 * excerpt of its body, up to four of its pictures and YouTube videos, its
 * points from reactions, its view count, its public comment stats and a
 * preview of its replies: the first one and the two newest.
 */
export const forumFeedRoute = buildRoute({
  route: {
    method: "get",
    path: "/feed",
    description:
      "One page of public topics across every readable forum, or one forum, ranked hot, new, active, top or most viewed",
    request: {
      query: z.object({
        forumId: z.coerce.number().int().positive().optional().openapi({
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
        page: z.coerce
          .number()
          .int()
          .min(1)
          .max(FORUM_FEED_MAX_PAGES)
          .default(1),
        sort: z.enum(FORUM_FEED_SORTS).default(FORUM_FEED_DEFAULT_SORT),
        t: z
          .enum(FORUM_FEED_TOP_WINDOWS)
          .default(FORUM_FEED_DEFAULT_TOP_WINDOW)
          .openapi({ description: "How far back `top` and `views` look." }),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              latestIds: z.array(z.number()).optional(),
              items: z.array(
                z.object({
                  author: zodContentPublicPerson.nullable(),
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
                  points: z.number(),
                  publishedAt: z.string().nullable(),
                  /** The first reply, and the newest ones (newest last). */
                  replies: zodTopicReplies,
                  slug: z.string(),
                  title: z.string(),
                  viewCount: z.number(),
                }),
              ),
              pageInfo: z.object({
                hasNextPage: z.boolean(),
                page: z.number(),
              }),
            }),
          },
        },
        description: "A page of ranked topics",
      },
      400: { description: "Invalid query parameters" },
      403: {
        content: {
          "application/json": {
            schema: z.object({
              accessRequired: z.literal(true),
              code: z.literal(CONTENT_ACCESS_REQUIRED_CODE),
            }),
          },
        },
        description: "The viewer may see the forum but not read its topics",
      },
      404: { description: "No forum the viewer may see" },
    },
  },
  handler: async c => {
    const { children, forumId, latestOnly, page, sort, t } =
      c.req.valid("query");
    const service = topicContent.publicService?.(c);
    if (!service?.findManyByIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    if (forumId !== undefined) {
      const access = createContentAccess(c);
      if (!(await access.canScope(forumContainers.id, forumId, "view"))) {
        throw new HTTPException(404, { message: "Forum not found." });
      }
      if (!(await access.canScope(forumContainers.id, forumId, "read"))) {
        return c.json(
          {
            accessRequired: true as const,
            code: CONTENT_ACCESS_REQUIRED_CODE,
          },
          403,
          { "Cache-Control": "private, no-store" },
        );
      }
    }

    const [forumIds, allowed] = await Promise.all([
      forumId === undefined
        ? null
        : children
          ? feedForumIds(c, forumId)
          : [forumId],
      readableForumIds(c),
    ]);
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
    const start = (page - 1) * FORUM_FEED_PAGE_SIZE;
    const slice = visible.slice(start, start + FORUM_FEED_PAGE_SIZE);
    const ids = slice.map(item => item.id);

    // The ranking is a minute old at most; the rows are read now, with the
    // viewer's access, so a topic hidden since then simply drops out.
    const [found, replies] = await Promise.all([
      service.findManyByIds(ids),
      loadReplies(c, ids),
    ]);
    const rows = new Map(found.map(row => [row.id, row]));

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
          if (!row || row.forum !== item.forum) return [];

          return [
            {
              author: row.author,
              closed: row.closedAt !== null,
              commentCount: item.commentCount,
              excerpt: excerptOf(row.body),
              forum: row.forum,
              id: row.id,
              lastActivityAt: item.lastActivityAt,
              media: richTextMediaOf(row.body, { limit: MEDIA_LIMIT }),
              pinned: item.pinned,
              points: item.points,
              publishedAt: iso(row.publishedAt),
              replies: replies.get(row.id) ?? { first: null, latest: [] },
              slug: row.slug,
              title: row.title,
              viewCount: item.viewCount,
            },
          ];
        }),
        pageInfo: {
          hasNextPage: visible.length > start + FORUM_FEED_PAGE_SIZE,
          page,
        },
      },
      200,
      headers,
    );
  },
});
