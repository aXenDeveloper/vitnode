import { z } from "@hono/zod-openapi";

import { CONTENT_TRASH_ORDER_BY, zodContentTrashEntry } from "@/content/trash";
import {
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";

/** Relative windows the bin's filters offer; the server reads its own clock. */
export const CONTENT_TRASH_WINDOWS = ["24h", "7d", "30d"] as const;

const WINDOW_MS: Record<(typeof CONTENT_TRASH_WINDOWS)[number], number> = {
  "24h": 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

/** The instant `window` before (or after) `now`. */
export const contentTrashWindow = (
  window: (typeof CONTENT_TRASH_WINDOWS)[number],
  now: Date,
  direction: -1 | 1,
): Date => new Date(now.getTime() + direction * WINDOW_MS[window]);

/** `?contentTypeId=forum.topic,blog.post&containerId=3&trashedWithin=7d&...` */
export const zodContentTrashListQuery = zodPaginationQuery.extend({
  containerId: z.coerce.number().int().positive().optional(),
  /** Comma-separated content type ids. */
  contentTypeId: z.string().max(1000).optional(),
  expiresBefore: z.iso.datetime().optional(),
  /** Expiring within this window from now. */
  expiresWithin: z.enum(CONTENT_TRASH_WINDOWS).optional(),
  /** `1`: only what the signed-in staff member moved to the bin. */
  mine: z.enum(["1"]).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  orderBy: z.enum(CONTENT_TRASH_ORDER_BY).optional(),
  search: z.string().max(255).optional(),
  trashedBy: z.coerce.number().int().positive().optional(),
  trashedFrom: z.iso.datetime().optional(),
  trashedTo: z.iso.datetime().optional(),
  /** Moved to the bin within this window before now. */
  trashedWithin: z.enum(CONTENT_TRASH_WINDOWS).optional(),
});

export const zodContentTrashListResponse = z.object({
  edges: z.array(zodContentTrashEntry),
  pageInfo: zodPaginationPageInfo,
});

/**
 * The bin's filter options and what the moderator may do: per content type,
 * whether any of their restore or purge grants reaches it.
 */
export const zodContentTrashTypesResponse = z.object({
  canPurge: z.boolean(),
  canRestore: z.boolean(),
  types: z.array(
    z.object({
      canPurge: z.boolean(),
      canRestore: z.boolean(),
      contentTypeId: z.string(),
      pluginId: z.string(),
      retentionDays: z.number().int(),
    }),
  ),
});

export const zodContentTrashIdParams = z.object({
  id: z.coerce.number().int().positive(),
});

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});
