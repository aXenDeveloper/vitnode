import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { zodContentTagChoice, zodContentTagLabel } from "@/content/tags/schema";
import {
  contentTagAuthorOf,
  mayAddContentTag,
} from "@/content/tags/server/author";
import { notifyContentTagSuggested } from "@/content/tags/server/notification";
import { suggestContentTag } from "@/content/tags/server/vocabulary";
import { core_tags } from "@/database/tags";
import { contentTagSuggestedEvent } from "@/events/content-tags";
import { filterMatchedEvent } from "@/events/spam";
import { findWordFilterHits } from "@/lib/moderation/spam/matcher";
import {
  countWordFilterHits,
  loadCompiledWordFilters,
} from "@/lib/moderation/spam/settings";
import { skipsWordFilter } from "@/lib/moderation/spam/trust";
import { tagErrorResponse } from "@/modules/admin/tags/lib/tag-errors";
import { json } from "@/modules/moderation/moderation.schema";

/** `code` of a refused suggestion, beside the vocabulary's own `TAG_*` codes. */
export const TAG_SUGGEST_CODES = {
  /** The label matched a word filter; `words` lists what to remove. */
  filtered: "TAG_FILTERED",
  /** None of the member's roles has "Suggest new tags". */
  forbidden: "TAG_SUGGEST_FORBIDDEN",
  /** The label is a tag only other roles may add. */
  restricted: "CONTENT_TAG_RESTRICTED",
} as const;

const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  words: z.array(z.string()).optional(),
});

/** The words of `label` a word filter refuses, after counting the hit. */
const filteredWords = async (
  c: Context,
  label: string,
  user: { id: number; roleId: number },
): Promise<string[]> => {
  if (await skipsWordFilter(c, user)) return [];
  const filters = await loadCompiledWordFilters(c);
  if (filters.length === 0) return [];
  const hits = findWordFilterHits(label, filters);
  if (hits.length === 0) return [];

  const filterIds = [...new Set(hits.map(hit => hit.filterId))];
  await countWordFilterHits(c, filterIds);
  await c.get("events").emit(filterMatchedEvent, {
    action: "reject",
    contentTypeId: "tag",
    filterIds,
    newMemberLink: false,
    userId: user.id,
  });

  return [...new Set(hits.map(hit => hit.matched))];
};

export const suggestTagRoute = buildRoute({
  route: {
    method: "post",
    path: "/suggest",
    description:
      'Suggest a tag the vocabulary lacks (signed-in members whose roles have "Suggest new tags"). Returns a `pending` tag the member can add to their records at once; readers do not see it until staff approve it in AdminCP, and the admins who may create tags are notified. A label that already is a tag returns that tag (`created: false`): active, the tag a merged one now points at, or the suggestion already waiting. A member has at most 10 suggestions waiting.',
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ label: zodContentTagLabel }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({ created: z.boolean(), tag: zodContentTagChoice }),
        "The label already was a tag",
      ),
      201: json(
        z.object({ created: z.boolean(), tag: zodContentTagChoice }),
        "Suggestion created",
      ),
      400: json(errorSchema, "Invalid label"),
      401: { description: "Not signed in" },
      403: json(errorSchema, "The member may not suggest, or add this tag"),
      409: json(errorSchema, "Staff retired this label"),
      422: json(errorSchema, "A word filter refused the label"),
      429: json(errorSchema, "Too many suggestions waiting"),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }
    const { label } = c.req.valid("json");
    const author = await contentTagAuthorOf(c, user);
    if (!author.canSuggest) {
      return c.json(
        {
          code: TAG_SUGGEST_CODES.forbidden,
          message: "Your roles cannot suggest tags.",
        },
        403,
      );
    }
    const words = await filteredWords(c, label, user);
    if (words.length > 0) {
      return c.json(
        {
          code: TAG_SUGGEST_CODES.filtered,
          message: "Remove the filtered words from the label.",
          words,
        },
        422,
      );
    }

    try {
      const result = await c
        .get("db")
        .transaction(
          async tx => await suggestContentTag(tx, { label, userId: user.id }),
        );
      const { status, ...summary } = result.tag;

      if (status === "active") {
        const [row] = await c
          .get("db")
          .select({
            recommended: core_tags.recommended,
            roleIds: core_tags.roleIds,
          })
          .from(core_tags)
          .where(eq(core_tags.id, summary.id))
          .limit(1);
        if (row && !mayAddContentTag(author, row.roleIds)) {
          return c.json(
            {
              code: TAG_SUGGEST_CODES.restricted,
              message: "Only some roles can add this tag.",
            },
            403,
          );
        }

        return c.json(
          {
            created: false,
            tag: {
              ...summary,
              ...(row?.recommended ? { recommended: true } : {}),
              ...(row?.roleIds ? { restricted: true } : {}),
            },
          },
          200,
        );
      }

      const tag = { ...summary, pending: true };
      if (!result.created) return c.json({ created: false, tag }, 200);

      await c.get("events").emit(contentTagSuggestedEvent, {
        label: tag.label,
        slug: tag.slug,
        tagId: tag.id,
        userId: user.id,
      });
      await notifyContentTagSuggested(c, { tag, userId: user.id });

      return c.json({ created: true, tag }, 201);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
