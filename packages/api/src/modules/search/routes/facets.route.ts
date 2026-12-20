import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { contentSearchHiddenAccess } from "@/content/server/hidden-access";

import {
  dateOrUndefined,
  positiveIntListOrUndefined,
  positiveIntOrUndefined,
} from "../lib/query-params";
import { resolveSearchTagFilter } from "../lib/tag-filter";
import { zodSearchTagsQuery } from "../search.schema";

export const facetsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "How many results each content type would have under the given filters. `types` is null when the search provider cannot count.",
    path: "/facets",
    request: {
      query: z.object({
        search: z.string().max(200).optional(),
        authorIds: z.string().max(512).optional(),
        containerId: z.string().optional(),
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
            schema: z.object({
              types: z.record(z.string(), z.number()).nullable(),
            }),
          },
        },
        description: "Result counts per content type",
      },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const filter = await resolveSearchTagFilter(c, query.tags);
    if (filter.missingTags.length > 0) return c.json({ types: {} });

    const types = await c.get("search").countByType({
      term: query.search,
      authorIds: positiveIntListOrUndefined(query.authorIds),
      containerId: positiveIntOrUndefined(query.containerId),
      dateFrom: dateOrUndefined(query.from),
      dateTo: dateOrUndefined(query.to),
      languageCode: query.lang,
      hiddenAccess: await contentSearchHiddenAccess(c),
      includePrivate: false,
      tagIds: filter.tagIds,
    });

    return c.json({ types });
  },
});
