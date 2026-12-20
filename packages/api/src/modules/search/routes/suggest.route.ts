import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { contentSearchHiddenAccess } from "@/content/server/hidden-access";

import { searchSuggestionsLimit } from "../lib/query-params";
import { zodSearchSuggestion, zodSearchTagSuggestion } from "../search.schema";

const SEARCH_SUGGEST_TAGS = 4;

export const suggestRoute = buildRoute({
  route: {
    method: "get",
    description:
      "As-you-type suggestions: content whose title words start with what was typed, best match first and the more popular item on a tie, plus the tags in use on readable content that match it.",
    path: "/suggest",
    request: {
      query: z.object({
        search: z.string().trim().min(1).max(100),
        first: z.string().optional(),
        lang: z.string().max(32).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(zodSearchSuggestion),
              /** Tags in use on what this viewer may read that match the term. */
              tags: z.array(zodSearchTagSuggestion),
            }),
          },
        },
        description: "Suggestions",
      },
    },
  },
  handler: async c => {
    const { first, lang, search } = c.req.valid("query");

    const hiddenAccess = await contentSearchHiddenAccess(c);
    const [items, tags] = await Promise.all([
      c.get("search").suggest({
        hiddenAccess,
        includePrivate: false,
        languageCode: lang,
        limit: searchSuggestionsLimit(first),
        term: search,
      }),
      c.get("search").tagSuggestions({
        // Only what everybody would also find: a hidden record its author
        // may see must not lend a tag to the suggestions.
        includePrivate: false,
        languageCode: lang,
        limit: SEARCH_SUGGEST_TAGS,
        term: search,
      }),
    ]);

    return c.json({ items, tags });
  },
});
