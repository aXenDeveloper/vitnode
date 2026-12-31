import { z } from "@hono/zod-openapi";

import { zodRichTextMedia } from "@/content/rich-text/media";
import { zodContentTagSummary } from "@/content/tags/schema";

import { zodPaginationQuery } from "../../lib/with-pagination";

const zodSearchPageInfo = z.object({
  totalCount: z.number(),
  count: z.number(),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  startCursor: z.number().nullable(),
  endCursor: z.number().nullable(),
});

export const zodSearchHitAuthor = z.object({
  id: z.number(),
  name: z.string(),
  nameCode: z.string(),
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  role: z
    .object({ color: z.string().nullable(), prefix: z.string().nullable() })
    .optional(),
});

export const zodSearchHitSchema = z.object({
  id: z.number(),
  pluginId: z.string(),
  itemType: z.string(),
  itemId: z.union([z.number().int(), z.string().max(64)]),
  languageCode: z.string(),
  authorId: z.number().nullable(),
  title: z.string(),
  content: z.string(),
  containerType: z.string().nullable(),
  containerId: z.number().nullable(),
  url: z.string().nullable(),
  isPublic: z.boolean(),
  isHidden: z.boolean(),
  image: z
    .object({
      url: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
    })
    .nullable(),
  imageId: z.number().nullable(),
  preview: z
    .object({
      media: z.array(zodRichTextMedia),
      replies: z.number().optional(),
      views: z.number().optional(),
    })
    .optional(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.date(),
  score: z.number().nullable(),
  tags: z.array(zodContentTagSummary).optional(),
  author: zodSearchHitAuthor.nullable(),
  authorIds: z.array(z.number()),
  authors: z.array(zodSearchHitAuthor),
});

export const zodSearchResultSchema = z.object({
  edges: z.array(zodSearchHitSchema),
  // The search index has its own pagination - a relevance-sorted page walks by
  // offset, and an ordinary one by row id - so it uses numeric cursors rather
  // than the opaque keyset cursor `withPagination` mints for a table.
  pageInfo: zodSearchPageInfo,
  /** The `tags` filter as it was resolved: current slugs, in request order. */
  tags: z.array(zodContentTagSummary).optional(),
  /**
   * Requested tag slugs that name no usable tag. When present, `edges` is
   * empty: an unknown tag narrows the search to nothing instead of being
   * dropped.
   */
  missingTags: z.array(z.string()).optional(),
});

/** One tag in the suggestions' Tags group or the results screen's filter. */
export const zodSearchTagSuggestion = zodContentTagSummary.extend({
  /** Records carrying it that this viewer may read. */
  count: z.number().int(),
});

/** `?tags=a,b`: tag slugs, every one required. */
export const zodSearchTagsQuery = z
  .string()
  .max(512)
  .optional()
  .openapi({ example: "postgresql,performance" });

export const zodSearchSuggestion = z.object({
  context: z.string().nullable(),
  createdAt: z.date(),
  excerpt: z.string(),
  id: z.number(),
  image: z
    .object({
      height: z.number().optional(),
      url: z.string(),
      width: z.number().optional(),
    })
    .nullable(),
  itemId: z.string(),
  itemType: z.string(),
  title: z.string(),
  url: z.string(),
});

export const zodSearchTimelineQuery = zodPaginationQuery.extend({
  previews: z.literal("true").optional(),
  lang: z.string().optional(),
});

export const zodSearchTimelineUserId = z
  .string()
  .regex(/^\d+$/, "Must be a whole number.")
  .refine(id => Number(id) <= 2_147_483_647)
  .openapi({ example: "1" });
