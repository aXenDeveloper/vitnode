import type { Context } from "hono";

import type { ContentSchemas } from "../../schemas";
import type { AnyContentTypeDefinition } from "../../types";

import { CONTENT_TAGS_KEY, contentTagIdsOf } from "./store";

/**
 * How many tags one record of a content type may carry on this site: what the
 * app configured for it, else the definition's `tags.max`. `null` for a type
 * that isn't registered or has no `tags`. Every write checks this number, and
 * `GET /tags/limit` tells it to forms. Server-only.
 *
 * A record may carry more after the limit was lowered; see
 * `contentTagsWithinLimit` in `@vitnode/api/content/tags/normalize`.
 *
 * @example
 * ```ts
 * import { contentTagLimitOf } from "@vitnode/api/content/server";
 *
 * const max = contentTagLimitOf(c, "forum.topic"); // 5 unless configured
 * ```
 */
export const contentTagLimitOf = (
  c: Context,
  contentTypeId: string,
): null | number => {
  const definition = (c.get("core")?.contentTypes ?? []).find(
    entry => entry.definition.id === contentTypeId,
  )?.definition;

  return definition ? contentTagLimitFor(c, definition) : null;
};

/** @internal {@link contentTagLimitOf} of a definition at hand. */
export const contentTagLimitFor = (
  c: Context,
  definition: Pick<AnyContentTypeDefinition, "id" | "tags">,
): null | number =>
  definition.tags.enabled
    ? (c.get("core")?.contentTagLimits?.get(definition.id) ??
      definition.tags.max)
    : null;

/**
 * @internal `schemas` whose `create` refuses more than `max` tags. A new record
 * has none to keep, so this says it before anything is written - an import that
 * passes its own transaction can go on. An update depends on the tags the
 * record carries, which the store reads.
 */
export const withContentTagLimit = <TDefinition>(
  schemas: ContentSchemas<TDefinition>,
  max: number,
): ContentSchemas<TDefinition> => ({
  ...schemas,
  create: schemas.create.superRefine((values, context) => {
    const tags = (values as Record<string, unknown>)[CONTENT_TAGS_KEY];
    if (contentTagIdsOf(tags).length <= max) return;

    context.addIssue({
      code: "too_big",
      inclusive: true,
      input: tags,
      maximum: max,
      message: `Add at most ${max} tags.`,
      origin: "array",
      path: [CONTENT_TAGS_KEY],
    });
  }),
});
