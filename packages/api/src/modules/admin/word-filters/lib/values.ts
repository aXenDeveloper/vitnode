import type { z } from "@hono/zod-openapi";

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
