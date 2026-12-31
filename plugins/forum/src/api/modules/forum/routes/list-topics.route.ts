import { z } from "@hono/zod-openapi";
import {
  CONTENT_SERIAL_MAX,
  zodContentPublicAttribution,
  zodContentPublicPerson,
} from "@vitnode/api/content";
import { readContentViewCounts } from "@vitnode/api/content/server";
import {
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@vitnode/api/lib/with-pagination";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { topicContent } from "@/database/topics";

import { forumReadError, forumReadErrors } from "../lib/feed-scope";
import { json } from "../lib/json-response";
import { forumStatsHeaders, iso, loadTopicStats } from "../lib/stats";

/**
 * One page of a forum's topics with their comment stats and view counts, for
 * the forum page.
 *
 * The page itself is read through the Content Engine's own public service -
 * the same published-and-not-hidden predicate, ordering and cursor format as
 * `GET /content/topics` - so a cursor from either route works on the other and
 * this route cannot drift into showing a topic that one would hide. The stats
 * for the page come in the same request, not a follow-up call that waits for
 * the ids.
 */
export const forumTopicsRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics",
    description:
      "One page of a forum's public topics, without bodies, each with its public comment count, last comment time and view count",
    request: {
      query: zodPaginationQuery.extend({
        forumId: z.coerce
          .number()
          .int()
          .positive()
          .max(CONTENT_SERIAL_MAX)
          .openapi({ example: 1 }),
      }),
    },
    responses: {
      200: json(
        z.object({
          edges: z.array(
            z.object({
              author: zodContentPublicPerson.nullable(),
              authorAttribution: zodContentPublicAttribution.nullable(),
              commentCount: z.number(),
              forum: z.number(),
              id: z.number(),
              lastCommentAt: z.string().nullable(),
              publishedAt: z.string().nullable(),
              slug: z.string(),
              title: z.string(),
              viewCount: z.number(),
            }),
          ),
          pageInfo: zodPaginationPageInfo,
        }),
        "A page of topics, newest first",
      ),
      ...forumReadErrors,
    },
  },
  handler: async c => {
    const { cursor, first, forumId, last, page } = c.req.valid("query");
    const service = topicContent.publicService?.(c);
    if (!service) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    const error = await forumReadError(c, forumId);
    if (error) return error;

    const { edges, pageInfo } = await service.findMany({
      filters: { forum: forumId },
      query: { cursor, first, last, page },
    });
    const ids = edges.map(edge => edge.id);
    const [topicStats, viewCounts, headers] = await Promise.all([
      loadTopicStats(c, ids),
      readContentViewCounts(c.get("db"), {
        contentTypeId: topicContent.definition.id,
        itemIds: ids,
      }),
      forumStatsHeaders(c),
    ]);
    const stats = new Map(topicStats.map(item => [item.topicId, item]));

    return c.json(
      {
        edges: edges.map(edge => {
          const stat = stats.get(edge.id);

          return {
            author: edge.author,
            authorAttribution: edge.authorAttribution,
            commentCount: stat?.commentCount ?? 0,
            forum: edge.forum,
            id: edge.id,
            lastCommentAt: stat?.lastCommentAt ?? null,
            publishedAt: iso(edge.publishedAt),
            slug: edge.slug,
            title: edge.title,
            viewCount: viewCounts.get(String(edge.id)) ?? 0,
          };
        }),
        pageInfo,
      },
      200,
      headers,
    );
  },
});
