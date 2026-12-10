import { z } from "@hono/zod-openapi";
import { core_search_index } from "@vitnode/api/database/search";
import { and, eq, sql } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { topicContentType } from "@/content/topic";

import { json } from "../lib/json-response";
import { normalizeSimilarText, similarTopicTerms } from "../lib/similar-terms";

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
      "Public topics whose title or text shares words with a draft title, for warning about duplicates while a topic is written",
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

    // Any word, as a prefix, so "grind" finds "grinder". The index only holds
    // what every guest may read once `isPublic` is set and `isHidden` is not.
    const query = sql`to_tsquery('simple', ${terms.map(term => `${term}:*`).join(" | ")})`;
    const rank = sql<number>`ts_rank(${core_search_index.searchVector}, ${query})`;
    const rows = await c
      .get("db")
      .select({
        forumId: core_search_index.containerId,
        id: core_search_index.itemId,
        rank,
        title: core_search_index.title,
        url: core_search_index.url,
      })
      .from(core_search_index)
      .where(
        and(
          eq(core_search_index.itemType, topicContentType.id),
          eq(core_search_index.isPublic, true),
          eq(core_search_index.isHidden, false),
          sql`${core_search_index.searchVector} @@ ${query}`,
        ),
      )
      .orderBy(sql`${rank} desc`)
      .limit(POOL);

    const seen = new Set<string>();
    const items = rows
      .flatMap(({ url, ...row }) => {
        const title = normalizeSimilarText(row.title);
        const matched = terms.filter(term => title.includes(term));

        // A title that shares nothing is a match in the text only: too loose.
        return url === null || matched.length === 0
          ? []
          : [{ ...row, matched, url }];
      })
      // More shared title words first, then Postgres' own rank.
      .sort((a, b) => b.matched.length - a.matched.length || b.rank - a.rank)
      // One row per title: a topic indexed in several languages, or two
      // topics with the same title, would only repeat each other.
      .filter(item => {
        const key = normalizeSimilarText(item.title.trim());
        if (seen.has(key)) return false;
        seen.add(key);

        return true;
      })
      .slice(0, LIMIT)
      .map(({ rank: _rank, ...item }) => item);

    return c.json({ items, terms }, 200, headers);
  },
});
