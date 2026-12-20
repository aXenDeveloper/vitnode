import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { CONTENT_TAG_LIMITS } from "@/content/tags/normalize";
import { zodContentTagChoice } from "@/content/tags/schema";
import { contentTagAuthorOf } from "@/content/tags/server/author";
import {
  hasActiveContentTags,
  searchContentTagVocabulary,
} from "@/content/tags/server/vocabulary";

import { positiveIntListOrUndefined } from "../../search/lib/query-params";

export const pickerTagsRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description:
      "Active tags the signed-in member can add to a record: labels that contain `search`, closest first, then the ones staff recommend, without the ids in `exclude` and without tags only other roles may add. `empty` is true when the vocabulary has no active tag at all; `canSuggest` when the member's roles may suggest a new one. Signed-in members only.",
    request: {
      query: z.object({
        search: z.string().trim().max(80).optional(),
        exclude: z.string().max(512).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              canSuggest: z.boolean(),
              empty: z.boolean(),
              tags: z.array(zodContentTagChoice),
            }),
          },
        },
        description: "Tags to pick from",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }
    const { exclude, search } = c.req.valid("query");
    const db = c.get("db");
    const author = await contentTagAuthorOf(c, user);

    const tags = await searchContentTagVocabulary(db, {
      exclude: positiveIntListOrUndefined(exclude) ?? [],
      limit: CONTENT_TAG_LIMITS.pickerLimit,
      roleIds: author.roleIds,
      term: search === "" ? undefined : search,
    });
    const empty = tags.length === 0 && !(await hasActiveContentTags(db));

    return c.json({ canSuggest: author.canSuggest, empty, tags });
  },
});
