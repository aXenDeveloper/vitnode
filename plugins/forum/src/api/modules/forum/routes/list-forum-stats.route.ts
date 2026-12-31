import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  zodContentPublicAttribution,
  zodContentPublicPerson,
} from "@vitnode/api/content";
import {
  richTextMediaOf,
  zodRichTextMedia,
} from "@vitnode/api/content/rich-text";
import { createContentAccess } from "@vitnode/api/content/server";
import { and, count, desc, eq, sql } from "drizzle-orm";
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
  authorAttribution: zodContentPublicAttribution.nullable(),
  /** The comment's slug, or `null` when the newest post is the topic itself. */
  commentSlug: z.string().nullable(),
  publishedAt: z.string().nullable(),
  topic: z.object({ id: z.number(), slug: z.string(), title: z.string() }),
});

const time = (value: null | string | undefined): number =>
  value ? new Date(value).getTime() : 0;

export const forumStatsRoute = buildRoute({
  route: {
    method: "get",
    path: "/stats/forums",
    description:
      "Public topic and comment counts per forum, with each forum's newest public topic, a recent cover, and the newest public post with its author",
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              forumId: z.number(),
              latestTopic: zodLatestTopic.nullable(),
              /** A recent public topic’s picture or video thumbnail. */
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
        // A text-only post should not immediately displace the forum image.
        // Bound the rich-text scan using the forum/publishedAt index. Cache
        // only an id, never an upload URL signed for the current reader.
        const counts = db
          .select({ forumId: topics.forum, value: count().as("topic_count") })
          .from(topics)
          .where(publicTopic())
          .groupBy(topics.forum)
          .as("counts");
        const recent = db
          .select({
            id: topics.id,
            publishedAt: topics.publishedAt,
            body: topics.body,
          })
          .from(topics)
          .where(and(eq(topics.forum, counts.forumId), publicTopic()))
          .orderBy(desc(topics.publishedAt), desc(topics.id))
          .limit(8)
          .as("recent");
        const cover = db
          .select({ id: recent.id })
          .from(recent)
          .where(
            sql`jsonb_path_exists(${recent.body}, '$.** ? (@.type == "image" || @.type == "youtube")')`,
          )
          // Prefer a photograph to a cropped video thumbnail.
          .orderBy(
            desc(
              sql`jsonb_path_exists(${recent.body}, '$.** ? (@.type == "image")')`,
            ),
            desc(recent.publishedAt),
            desc(recent.id),
          )
          .limit(1)
          .as("cover");
        const [topicCounts, commentCounts, latest, latestComments] =
          await Promise.all([
            db
              .select({
                forumId: counts.forumId,
                value: counts.value,
                coverId: cover.id,
              })
              .from(counts)
              .leftJoinLateral(cover, sql`true`),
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
                topicId: topics.id,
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
    const visible = readable
      ? topicCounts.filter(row => readable.has(row.forumId))
      : topicCounts;

    // Authors, pictures and comment slugs are read now, with the viewer's
    // access, like the feed: a post hidden since the cache was filled drops out.
    const topicService = topicContent.publicService?.(c);
    const commentService = commentContent.publicService?.(c);
    if (!topicService?.findManyByIds || !commentService?.findManyByIds) {
      throw new HTTPException(500, {
        message: "Topics and comments need a public API.",
      });
    }
    const idsOf = (byForum: ReadonlyMap<number, { id: number }>) =>
      visible.flatMap(({ forumId }) => {
        const newest = byForum.get(forumId);
        return newest ? [newest.id] : [];
      });
    const [topicRows, commentRows] = await Promise.all([
      topicService.findManyByIds([
        ...new Set([
          ...idsOf(latestOf),
          ...visible.flatMap(({ coverId }) =>
            coverId === null ? [] : [coverId],
          ),
        ]),
      ]),
      commentService.findManyByIds(idsOf(latestCommentOf)),
    ]);
    const topicRowOf = new Map(topicRows.map(row => [row.id, row]));
    const commentRowOf = new Map(commentRows.map(row => [row.id, row]));

    const items = visible.map(({ forumId, value, coverId }) => {
      const coverRow = coverId === null ? undefined : topicRowOf.get(coverId);
      const media = coverRow ? richTextMediaOf(coverRow.body) : [];
      const newestTopic = latestOf.get(forumId);
      const topicRow = newestTopic ? topicRowOf.get(newestTopic.id) : undefined;
      const newestComment = latestCommentOf.get(forumId);
      const commentRow = newestComment
        ? commentRowOf.get(newestComment.id)
        : undefined;

      let lastPost: null | z.infer<typeof zodLastPost> = null;
      if (
        newestComment &&
        commentRow &&
        (!topicRow ||
          time(newestComment.publishedAt) >= time(newestTopic?.publishedAt))
      ) {
        lastPost = {
          author: commentRow.author,
          authorAttribution: commentRow.authorAttribution,
          commentSlug: commentRow.slug,
          publishedAt: newestComment.publishedAt,
          topic: {
            id: newestComment.topicId,
            slug: newestComment.topicSlug,
            title: newestComment.topicTitle,
          },
        };
      } else if (newestTopic && topicRow) {
        lastPost = {
          author: topicRow.author,
          authorAttribution: topicRow.authorAttribution,
          commentSlug: null,
          publishedAt: newestTopic.publishedAt,
          topic: {
            id: newestTopic.id,
            slug: newestTopic.slug,
            title: newestTopic.title,
          },
        };
      }

      return {
        forumId,
        latestTopic:
          newestTopic && topicRow
            ? {
                id: newestTopic.id,
                publishedAt: newestTopic.publishedAt,
                slug: newestTopic.slug,
                title: newestTopic.title,
              }
            : null,
        cover: media.find(item => item.kind === "image") ?? media[0] ?? null,
        lastPost,
        commentCount: commentCountOf.get(forumId) ?? 0,
        topicCount: value,
      };
    });
    return c.json({ items }, 200, headers);
  },
});
