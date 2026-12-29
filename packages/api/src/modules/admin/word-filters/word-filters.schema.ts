import { z } from "@hono/zod-openapi";

import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@/lib/moderation/spam/const";
import { wordFilterPatternIssue } from "@/lib/moderation/spam/matcher";

export const wordFilterSchema = z.object({
  action: z.enum(FILTER_ACTIONS),
  applyToProfiles: z.boolean(),
  createdAt: z.date(),
  enabled: z.boolean(),
  hits: z.number(),
  id: z.number(),
  match: z.enum(FILTER_MATCH),
  pattern: z.string(),
  replacement: z.string().nullable(),
});

export const wordFilterBody = z.object({
  action: z.enum(FILTER_ACTIONS),
  applyToProfiles: z.boolean(),
  enabled: z.boolean(),
  match: z.enum(FILTER_MATCH),
  pattern: z
    .string()
    .trim()
    .min(1)
    .max(WORD_FILTER_LIMITS.patternMaxLength)
    .refine(value => wordFilterPatternIssue(value) === null, {
      message: `Enter some letters or digits, with at most ${WORD_FILTER_LIMITS.maxWildcards} "*" wildcards.`,
    }),
  /** For `replace`; empty or `null` masks the match with `*`. */
  replacement: z
    .string()
    .max(WORD_FILTER_LIMITS.replacementMaxLength)
    .nullable(),
});

export const idParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const wordFilterIds = z
  .array(z.number().int().positive())
  .min(1)
  .max(WORD_FILTER_LIMITS.maxFilters);

/** `PATCH /bulk`: turns filters on or off and/or sets their action. */
export const wordFilterBulkUpdateBody = z
  .object({
    action: z.enum(FILTER_ACTIONS).optional(),
    enabled: z.boolean().optional(),
    ids: wordFilterIds,
  })
  .refine(body => body.action !== undefined || body.enabled !== undefined, {
    message: "Set `action`, `enabled` or both.",
  });

/** `POST /bulk-delete`. */
export const wordFilterBulkDeleteBody = z.object({ ids: wordFilterIds });

/** `POST /import`: many filters at once, matched to saved ones by pattern + match. */
export const wordFilterImportBody = z.object({
  filters: z.array(wordFilterBody).min(1).max(WORD_FILTER_LIMITS.maxFilters),
  /** Saved filters with the same pattern and match take the imported settings. */
  overwrite: z.boolean(),
});

export const wordFilterIdsResponse = z.object({ ids: z.array(z.number()) });
