import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { zodContentPublicPerson } from "@vitnode/api/content";
import {
  richTextMediaOf,
  zodRichTextMedia,
} from "@vitnode/api/content/rich-text";
import { createContentAccess } from "@vitnode/api/content/server";
import { and, count, desc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import {
  forumStatsCache,
  readForumStatsGeneration,
} from "@/api/lib/stats-cache";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";

import { json } from "../lib/json-response";
import { publicComment, publicTopic } from "../lib/public-condition";
import { forumStatsHeaders, iso } from "../lib/stats";

/**
 * The forums whose topics the viewer may read, or `null` for all of them.
 * The cached stats are everybody's; each response keeps only these rows, so a
 * restricted forum's counts and newest title never reach anyone else.
 */
export const readableForumIds = async (
  c: Context,
): Promise<null | Set<number>> => {
  const allowed = await createContentAccess(c).allowedScopes(
    forumContainers.id,
    "read",
  );

  return allowed.all ? null : new Set(allowed.ids.map(Number));
};

const zodLatestTopic = z.object({
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  title: z.string(),
});

const zodLastPost = z.object({
  author: zodContentPublicPerson.nullable(),
  /** The comment's slug, or `null` when the newest post is the topic itself. */
  commentSlug: z.string().nullable(),
  publishedAt: z.string().nullable(),
  topic: z.object({ slug: z.string(), title: z.string() }),
});

const time = (value: null | string | undefined): number =>
  value ? new Date(value).getTime() : 0;

export const forumStatsRoute = buildRoute({
  route: {
    method: "get",
    path: "/stats/forums",
    description:
      "Public topic and comment counts per forum, with each forum's newest public topic, its first picture or video, and the newest public post with its author",
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              forumId: z.number(),
              latestTopic: zodLatestTopic.nullable(),
              /** The newest topic's first picture or video, for a cover. */
              cover: zodRichTextMedia.nullable(),
              /** The newest public topic or comment, whichever came last. */
              lastPost: zodLastPost.nullable(),
              commentCount: z.number(),
              topicCount: z.number(),
            }),
          ),
        }),
        "Stats for every forum with at least one public topic",
      ),
    },
  },
  handler: async c => {
    const db = c.get("db");
    const topics = topicContent.table;
    const comments = commentContent.table;

    // Four whole-table aggregates, read by every forum index visit - cached
    // until a forum write moves the generation.
    const { commentCounts, latest, latestComments, topicCounts } = await c
      .get("cache")
      .entry(forumStatsCache, await readForumStatsGeneration(c))
      .remember(async () => {
        const [topicCounts, commentCounts, latest, latestComments] =
          await Promise.all([
            db
              .select({ forumId: topics.forum, value: count() })
              .from(topics)
              .where(publicTopic())
              .groupBy(topics.forum),
            db
              .select({ forumId: topics.forum, value: count() })
              .from(comments)
              .innerJoin(topics, eq(comments.topic, topics.id))
              .where(and(publicComment(), publicTopic()))
              .groupBy(topics.forum),
            db
              .selectDistinctOn([topics.forum], {
                forumId: topics.forum,
                id: topics.id,
                publishedAt: topics.publishedAt,
                slug: topics.slug,
                title: topics.title,
              })
              .from(topics)
              .where(publicTopic())
              .orderBy(topics.forum, desc(topics.publishedAt), desc(topics.id)),
            db
              .selectDistinctOn([topics.forum], {
                forumId: topics.forum,
                id: comments.id,
                publishedAt: comments.publishedAt,
                topicSlug: topics.slug,
                topicTitle: topics.title,
              })
              .from(comments)
              .innerJoin(topics, eq(comments.topic, topics.id))
              .where(and(publicComment(), publicTopic()))
              .orderBy(
                topics.forum,
                desc(comments.publishedAt),
                desc(comments.id),
              ),
          ]);

        // Dates are serialized here so a cache hit and a miss hand the
        // mapper below the same shape.
        return {
          commentCounts,
          latest: latest.map(row => ({
            ...row,
            publishedAt: iso(row.publishedAt),
          })),
          latestComments: latestComments.map(row => ({
            ...row,
            publishedAt: iso(row.publishedAt),
          })),
          topicCounts,
        };
      });

    const commentCountOf = new Map(
      commentCounts.map(row => [row.forumId, row.value]),
    );
    const latestOf = new Map(latest.map(row => [row.forumId, row]));
    const latestCommentOf = new Map(
      latestComments.map(row => [row.forumId, row]),
    );
    const [readable, headers] = await Promise.all([
      readableForumIds(c),
      forumStatsHeaders(c),
    ]);
    const visible = topicCounts.filter(
      row => !readable || readable.has(row.forumId),
    );

    // Authors, pictures and comment slugs are read now, with the viewer's
    // access, like the feed: a post hidden since the cache was filled drops out.
    const topicService = topicContent.publicService?.(c);
    const commentService = commentContent.publicService?.(c);
    if (!topicService?.findManyByIds || !commentService?.findManyByIds) {
      throw new HTTPException(500, {
        message: "Topics and comments need a public API.",
      });
    }
    const topicIds = visible.flatMap(row => {
      const newest = latestOf.get(row.forumId);

      return newest ? [newest.id] : [];
    });
    const commentIds = visible.flatMap(row => {
      const newest = latestCommentOf.get(row.forumId);

      return newest ? [newest.id] : [];
    });
    const [topicRows, commentRows] = await Promise.all([
      topicService.findManyByIds(topicIds),
      commentService.findManyByIds(commentIds),
    ]);
    const topicRowOf = new Map(topicRows.map(row => [row.id, row]));
    const commentRowOf = new Map(commentRows.map(row => [row.id, row]));

    const lastPostOf = (
      forumId: number,
    ): null | z.infer<typeof zodLastPost> => {
      const newestTopic = latestOf.get(forumId);
      const topicRow = newestTopic ? topicRowOf.get(newestTopic.id) : undefined;
      const newestComment = latestCommentOf.get(forumId);
      const commentRow = newestComment
        ? commentRowOf.get(newestComment.id)
        : undefined;

      if (
        newestComment &&
        commentRow &&
        (!topicRow ||
          time(newestComment.publishedAt) >= time(newestTopic?.publishedAt))
      ) {
        return {
          author: commentRow.author,
          commentSlug: commentRow.slug,
          publishedAt: newestComment.publishedAt,
          topic: {
            slug: newestComment.topicSlug,
            title: newestComment.topicTitle,
          },
        };
      }
      if (newestTopic && topicRow) {
        return {
          author: topicRow.author,
          commentSlug: null,
          publishedAt: newestTopic.publishedAt,
          topic: { slug: newestTopic.slug, title: newestTopic.title },
        };
      }

      return null;
    };

    return c.json(
      {
        items: visible.map(row => {
          const newest = latestOf.get(row.forumId);
          const newestRow = newest ? topicRowOf.get(newest.id) : undefined;

          return {
            forumId: row.forumId,
            latestTopic: newest
              ? {
                  id: newest.id,
                  publishedAt: newest.publishedAt,
                  slug: newest.slug,
                  title: newest.title,
                }
              : null,
            cover: newestRow
              ? (richTextMediaOf(newestRow.body, { limit: 1 })[0] ?? null)
              : null,
            lastPost: lastPostOf(row.forumId),
            commentCount: commentCountOf.get(row.forumId) ?? 0,
            topicCount: row.value,
          };
        }),
      },
      200,
      headers,
    );
  },
});
