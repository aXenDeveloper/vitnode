import { z } from "@hono/zod-openapi";

import {
  zodContentTagAdmin,
  zodContentTagLabel,
  zodContentTagSummary,
} from "@/content/tags/schema";

export const tagIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

export const tagErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

/** Roles a restricted tag names: `null` lets everyone add it. */
const zodTagRoleIds = z
  .array(z.number().int().positive())
  .min(1)
  .max(100)
  .nullable();

export const tagCreateBody = z.object({
  label: zodContentTagLabel,
  recommended: z.boolean().optional(),
  roleIds: zodTagRoleIds.optional(),
});

/** A rename, the tag's options, or both. */
export const tagUpdateBody = z.object({
  label: zodContentTagLabel.optional(),
  recommended: z.boolean().optional(),
  roleIds: zodTagRoleIds.optional(),
});

export const tagMergeBody = z.object({
  targetId: z.number().int().positive(),
});

export const ADMIN_TAGS_PAGE_SIZE = 25;

export const adminTagsListQuery = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(["active", "archived", "merged", "pending", "all"]).optional(),
  page: z.coerce.number().int().positive().max(10_000).optional(),
});

export const adminTagsListSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  /** Suggestions waiting over the whole vocabulary, whatever the filter. */
  pending: z.number().int(),
  tags: z.array(zodContentTagAdmin),
  total: z.number().int(),
});

export const adminTagWriteSchema = z.object({
  created: z.boolean(),
  tag: zodContentTagSummary,
});

export const adminTagMergePreviewSchema = z.object({
  source: zodContentTagSummary.extend({ usage: z.number().int() }),
  target: zodContentTagSummary.extend({ usage: z.number().int() }),
  /** Records carrying both: they keep one association. */
  overlap: z.number().int(),
  /** Records the target carries once the merge finishes. */
  result: z.number().int(),
});
