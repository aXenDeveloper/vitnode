import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { contentSearchHiddenAccess } from "@/content/server/hidden-access";
import { json } from "@/modules/openapi";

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
        profile: z.literal("1").optional(),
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
      200: json(
        z.object({
          profileTypes: z.record(z.string(), z.number()).optional(),
          types: z.record(z.string(), z.number()).nullable(),
        }),
        "Result counts per content type",
      ),
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const filter = await resolveSearchTagFilter(c, query.tags);
    if (filter.missingTags.length > 0) return c.json({ types: {} });

    const params = {
      term: query.search,
      authorIds: positiveIntListOrUndefined(query.authorIds),
      containerId: positiveIntOrUndefined(query.containerId),
      dateFrom: dateOrUndefined(query.from),
      dateTo: dateOrUndefined(query.to),
      languageCode: query.lang,
      hiddenAccess: await contentSearchHiddenAccess(c),
      includePrivate: false,
      tagIds: filter.tagIds,
    };
    if (query.profile && params.authorIds?.length === 1) {
      return c.json(await c.get("search").profileCounts(params), 200, {
        "Cache-Control": "private, no-store",
      });
    }
    const types = await c.get("search").countByType(params);
    return c.json({ types });
  },
});
