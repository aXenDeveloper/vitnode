import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { contentSearchHiddenAccess } from "@/content/server/hidden-access";
import { core_user_follows } from "@/database/user-follows";
import { json } from "@/modules/openapi";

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
        scope: z.enum(["following", "mine"]).optional(),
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
      200: json(zodSearchResultSchema, "Search results"),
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

    let authorIds = positiveIntListOrUndefined(query.authorIds);
    let authorId = positiveIntOrUndefined(query.authorId);
    if (query.scope) {
      c.header("Cache-Control", "private, no-store");
      const user = c.get("user");
      if (!user) throw new HTTPException(401);
      if (query.authorId || query.authorIds) throw new HTTPException(400);
      if (query.scope === "mine") {
        authorId = user.id;
      } else {
        const follows = await c
          .get("db")
          .select({ id: core_user_follows.followingId })
          .from(core_user_follows)
          .where(
            and(
              eq(core_user_follows.followerId, user.id),
              isNull(core_user_follows.unfollowedAt),
            ),
          )
          .limit(5001);
        // An empty author list means unrestricted search. Never send it downstream.
        if (!follows.length) return c.json({ ...emptySearchResult(), ...echo });
        if (follows.length > 5000) throw new HTTPException(422);
        authorIds = follows.map(row => row.id);
      }
    }

    const result = await c.get("search").search({
      term: query.search,
      itemTypes: query.types
        ? query.types.split(",").filter(Boolean)
        : undefined,
      authorId,
      authorIds,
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
