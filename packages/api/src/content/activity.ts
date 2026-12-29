import { z } from "zod";

import { zodContentPublicPerson } from "./public-person";
import { zodContentTagSummary } from "./tags/schema";

/** The plugin id the Content Engine's own activity is stored under. */
export const CONTENT_ACTIVITY_CORE_PLUGIN_ID = "@vitnode/core";

/**
 * What the Content Engine records on a record that has a comment thread:
 * closed and reopened (`close`), moved (`move`), a new title
 * (`admin.titleField`) and changed tags (`tags`). Plugins record their own
 * actions under their own id.
 */
export const CONTENT_ACTIVITY_CORE_ACTIONS = [
  "closed",
  "moved",
  "renamed",
  "reopened",
  "tags_changed",
] as const;

export type ContentActivityCoreAction =
  (typeof CONTENT_ACTIVITY_CORE_ACTIONS)[number];

/** Most entries one record's activity answer carries: the newest ones. */
export const CONTENT_ACTIVITY_MAX_ENTRIES = 200;

/** A container or record named by an entry, with its name when it was written. */
export const zodContentActivityPlace = z.object({
  id: z.union([z.number(), z.string()]),
  /** The name in the reader's language, or as stored; `null` when unknown. */
  label: z.string().nullable(),
  /** The container's URL segment, when it still exists. */
  slug: z.string().nullable().optional(),
});

export type ContentActivityPlace = z.infer<typeof zodContentActivityPlace>;

/** `data` of a `moved` entry. */
export const zodContentActivityMoved = z.object({
  from: z.array(zodContentActivityPlace),
  to: zodContentActivityPlace,
});

/** `data` of a `renamed` entry. */
export const zodContentActivityRenamed = z.object({
  from: z.string(),
  to: z.string(),
});

/** `data` of a `tags_changed` entry: active tags only, never suggestions. */
export const zodContentActivityTagsChanged = z.object({
  added: z.array(zodContentTagSummary),
  removed: z.array(zodContentTagSummary),
});

/**
 * One thing that happened to a record, as `GET /thread/activity` answers it.
 * `data` depends on `pluginId` and `action`; parse the core actions with the
 * `zodContentActivity*` schemas.
 */
export const zodContentActivityEntry = z.object({
  action: z.string(),
  /** Who did it, or `null` for a deleted account or the system. */
  actor: zodContentPublicPerson.nullable(),
  createdAt: z.string(),
  data: z.record(z.string(), z.unknown()),
  id: z.number(),
  pluginId: z.string(),
});

export type ContentActivityEntry = z.infer<typeof zodContentActivityEntry>;
