import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { contentSearchHiddenAccess } from "@/content/server/hidden-access";

import { zodPaginationQuery } from "../../../lib/with-pagination";
import { withSearchPreviews } from "../lib/previews";
import {
  dateOrUndefined,
  positiveIntListOrUndefined,
  positiveIntOrUndefined,
} from "../lib/query-params";
import { emptySearchResult, resolveSearchTagFilter } from "../lib/tag-filter";
import { zodSearchResultSchema, zodSearchTagsQuery } from "../search.schema";

export const searchRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Search and browse indexed community content. `tags` takes tag slugs (current, old or merged) and requires every one of them.",
    path: "/",
    request: {
      query: zodPaginationQuery.extend({
        previews: z.literal("true").optional(),
        search: z.string().max(200).optional(),
        types: z.string().max(512).optional(),
        authorId: z.string().optional(),
        authorIds: z.string().max(512).optional(),
        containerId: z.string().optional(),
        sort: z.enum(["newest", "oldest", "relevance"]).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        lang: z.string().max(32).optional(),
        tags: zodSearchTagsQuery,
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: zodSearchResultSchema,
          },
        },
        description: "Search results",
      },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const filter = await resolveSearchTagFilter(c, query.tags);
    const echo =
      filter.tagIds === undefined
        ? {}
        : { missingTags: filter.missingTags, tags: filter.tags };
    // A tag nobody may filter by narrows the search to nothing; dropping it
    // would answer a broader question than the one asked.
    if (filter.missingTags.length > 0) {
      return c.json({ ...emptySearchResult(), ...echo });
    }

    const result = await c.get("search").search({
      term: query.search,
      itemTypes: query.types
        ? query.types.split(",").filter(Boolean)
        : undefined,
      authorId: positiveIntOrUndefined(query.authorId),
      authorIds: positiveIntListOrUndefined(query.authorIds),
      containerId: positiveIntOrUndefined(query.containerId),
      sort: query.sort,
      dateFrom: dateOrUndefined(query.from),
      dateTo: dateOrUndefined(query.to),
      first: positiveIntOrUndefined(query.first),
      cursor: query.cursor,
      languageCode: query.lang,
      hiddenAccess: await contentSearchHiddenAccess(c),
      includePrivate: false,
      tagIds: filter.tagIds,
    });

    if (!query.previews) return c.json({ ...result, ...echo });
    const edges = await withSearchPreviews(c, result.edges, query.lang);
    return c.json({ ...result, ...echo, edges });
  },
});
