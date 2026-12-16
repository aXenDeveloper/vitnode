import type { z } from "@hono/zod-openapi";

import type { core_moderation_word_filters } from "@/database/content-filters";

import { normalizeFilterPattern } from "@/lib/moderation/spam/matcher";

import type { wordFilterBody } from "../word-filters.schema";

/** The row values of a saved filter: the pattern normalized, an empty replacement cleared. */
export const wordFilterValues = (body: z.infer<typeof wordFilterBody>) => ({
  action: body.action,
  applyToProfiles: body.applyToProfiles,
  enabled: body.enabled,
  match: body.match,
  pattern: normalizeFilterPattern(body.pattern),
  replacement:
    body.action === "replace" && body.replacement?.trim()
      ? body.replacement
      : null,
});

/** A saved filter in the shape of {@link wordFilterValues}, to audit an edit against. */
export const savedWordFilterValues = (
  row: typeof core_moderation_word_filters.$inferSelect,
): ReturnType<typeof wordFilterValues> => ({
  action: row.action,
  applyToProfiles: row.applyToProfiles,
  enabled: row.enabled,
  match: row.match,
  pattern: row.pattern,
  replacement: row.replacement,
});
