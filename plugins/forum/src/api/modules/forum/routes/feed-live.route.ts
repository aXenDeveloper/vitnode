import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { topicContent } from "@/database/topics";

import { loadReplies, zodTopicReplies } from "../lib/feed-replies";
import { json } from "../lib/json-response";
import { parseTopicIds, zodTopicIdsQuery } from "../lib/reads";
import { loadEffectiveSolutions } from "../lib/solution-eligibility";
import { forumStatsHeaders, iso, loadTopicStats } from "../lib/stats";

/**
 * The parts of feed cards that move while a reader looks at them - comment
 * count, last activity and the reply preview - for the given topics, read now
 * with the viewer's access. A feed asks for the cards on screen after a live
 * signal, instead of reloading whole pages. Topics the viewer cannot read are
 * left out.
 */
export const feedLiveRoute = buildRoute({
  route: {
    method: "get",
    path: "/feed/live",
    description:
      "The live parts of feed cards - comment count, last activity, reply preview - for the given topics",
    request: { query: zodTopicIdsQuery },
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              commentCount: z.number(),
              id: z.number(),
              lastActivityAt: z.string().nullable(),
              replies: zodTopicReplies,
              /** Has a public solution now. */
              solved: z.boolean(),
            }),
          ),
        }),
        "The readable topics' live parts",
      ),
      400: { description: "Invalid topic ids" },
    },
  },
  handler: async c => {
    const requested = parseTopicIds(c.req.valid("query").ids);
    const service = topicContent.publicService?.(c);
    if (!service?.findManyByIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    const rows = await service.findManyByIds([...new Set(requested)], {
      select: ["id", "publishedAt"],
    });
    const ids = rows.map(row => row.id);
    const [stats, replies, solved, headers] = await Promise.all([
      loadTopicStats(c, ids),
      loadReplies(c, ids),
      loadEffectiveSolutions(c, ids),
      forumStatsHeaders(c),
    ]);
    const statsById = new Map(stats.map(item => [item.topicId, item]));

    return c.json(
      {
        items: rows.map(row => {
          const stat = statsById.get(row.id);

          return {
            commentCount: stat?.commentCount ?? 0,
            id: row.id,
            // Like the ranking: the last comment, or the topic itself.
            lastActivityAt: stat?.lastCommentAt ?? iso(row.publishedAt),
            replies: replies.get(row.id) ?? { first: null, latest: [] },
            solved: solved.has(row.id),
          };
        }),
      },
      200,
      headers,
    );
  },
});
