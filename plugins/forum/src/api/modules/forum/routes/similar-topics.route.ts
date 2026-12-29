import { z } from "@hono/zod-openapi";
import { core_search_index } from "@vitnode/api/database/search";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { topicContentType } from "@/content/topic";
import { topicContent } from "@/database/topics";

import { json } from "../lib/json-response";
import { matchSimilarTopics, similarTopicTerms } from "../lib/similar-terms";
import { readableForumIds } from "./list-forum-stats.route";

/** Most topics one answer holds, and the rows read to pick them. */
const LIMIT = 5;
const POOL = 40;

const zodSimilarTopic = z.object({
  /** The forum the topic is in, from the search index. */
  forumId: z.number().nullable(),
  id: z.string(),
  /** The searched words found in the title, for highlighting. */
  matched: z.array(z.string()),
  title: z.string(),
  url: z.string(),
});

export const similarTopicsRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/similar",
    description:
      "Topics the viewer may read whose title or text shares words with a draft title, for warning about duplicates while a topic is written",
    request: {
      query: z.object({
        title: z.string().trim().min(3).max(200),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(zodSimilarTopic),
          /** The words that were searched for. */
          terms: z.array(z.string()),
        }),
        "Up to five similar topics, the closest first",
      ),
      400: {
        description: "A title shorter than 3 or longer than 200 characters",
      },
    },
  },
  handler: async c => {
    const { title } = c.req.valid("query");
    const terms = similarTopicTerms(title);
    const headers = { "Cache-Control": "private, max-age=60" };
    if (terms.length === 0) return c.json({ items: [], terms }, 200, headers);

    const service = topicContent.publicService?.(c);
    if (!service?.findReadableIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }
    const forums = await readableForumIds(c);

    // Any word, as a prefix, so "grind" finds "grinder". `isPublic` only says
    // the topic is published: who may read its forum is a separate rule, so
    // other forums are left out before the limit.
    const query = sql`to_tsquery('simple', ${terms.map(term => `${term}:*`).join(" | ")})`;
    const rank = sql<number>`ts_rank(${core_search_index.searchVector}, ${query})`;
    const rows = await c
      .get("db")
      .select({
        forumId: core_search_index.containerId,
        id: core_search_index.itemId,
        title: core_search_index.title,
        url: core_search_index.url,
      })
      .from(core_search_index)
      .where(
        and(
          eq(core_search_index.itemType, topicContentType.id),
          eq(core_search_index.isPublic, true),
          eq(core_search_index.isHidden, false),
          forums === null
            ? undefined
            : or(
                isNull(core_search_index.containerId),
                inArray(core_search_index.containerId, [...forums]),
              ),
          sql`${core_search_index.searchVector} @@ ${query}`,
        ),
      )
      .orderBy(sql`${rank} desc`)
      .limit(POOL);

    // The index can lag behind a hide, a move or a new access rule, so the
    // topics themselves have the last word.
    const readable = new Set(
      (await service.findReadableIds(rows.map(row => Number(row.id)))).map(
        String,
      ),
    );
    const items = matchSimilarTopics(
      rows.filter(row => readable.has(row.id)),
      terms,
    ).slice(0, LIMIT);

    return c.json({ items, terms }, 200, headers);
  },
});
