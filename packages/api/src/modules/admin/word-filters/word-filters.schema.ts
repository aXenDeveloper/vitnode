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
