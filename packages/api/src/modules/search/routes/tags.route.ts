import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { MAX_SEARCH_TAG_SUGGESTIONS } from "@/lib/search-tags";

import { positiveIntOrUndefined } from "../lib/query-params";
import { resolveSearchTagFilter } from "../lib/tag-filter";
import { zodSearchTagsQuery, zodSearchTagSuggestion } from "../search.schema";

const DEFAULT_SEARCH_TAGS = 8;

export const tagsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Tags in use on content this viewer may read, with how many such records carry each. With `tags`, only tags that also appear on records carrying every one of them (the selected tags themselves are left out); with `search`, only tags whose label contains it.",
    path: "/tags",
    request: {
      query: z.object({
        search: z.string().trim().max(100).optional(),
        tags: zodSearchTagsQuery,
        first: z.string().optional(),
        lang: z.string().max(32).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ tags: z.array(zodSearchTagSuggestion) }),
          },
        },
        description: "Tags",
      },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const filter = await resolveSearchTagFilter(c, query.tags);
    if (filter.missingTags.length > 0) return c.json({ tags: [] });

    const tags = await c.get("search").tagSuggestions({
      // Published, public records only: a hidden record its author or a
      // moderator may still find does not lend its tags to discovery.
      includePrivate: false,
      languageCode: query.lang,
      limit: Math.min(
        positiveIntOrUndefined(query.first) ?? DEFAULT_SEARCH_TAGS,
        MAX_SEARCH_TAG_SUGGESTIONS,
      ),
      tagIds: filter.tagIds,
      term: query.search === "" ? undefined : query.search,
    });

    return c.json({ tags });
  },
});
