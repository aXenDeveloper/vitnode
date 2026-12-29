import type { Context } from "hono";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition, ContentSelect } from "../types";
import type { ResolvedContentHistoricalState } from "./historical-state";
import type { ContentDatabase } from "./service";

import { CONTENT_ACTIVITY_CORE_PLUGIN_ID } from "../activity";
import { contentIdKey, requireContentId } from "../ids";
import { recordContentActivity } from "./activity";
import { contentMentionFields } from "./mention-target";
import { recordContentMentionBaseline } from "./mentions";
import { contentPublicStateOf } from "./page-cache";

/**
 * Derived data that doesn't have a historical record yet.
 *
 * - `publicReads`: cached pages, lists, sitemap files and API reads that were
 *   built without it, here and at `content.revalidateOrigins`, and the
 *   statistics its plugin caches. Only for a record that readers can see.
 * - `search`: its document in the search index. Drafts and hidden records have
 *   one too, which only the people who may see them can find.
 * - `access`: everything cached that a container collection, or a scope with
 *   access rules, decides: its tree, and the pages, lists, sitemap files and
 *   API reads of what is filed in it. Until then they can show what a new rule
 *   hides. Left by `createIn` of a container service and by
 *   `setContentAccessRules`, never by a record.
 */
export type ContentHistoricalWork = "access" | "publicReads" | "search";

/**
 * What is left to do for one record written by `createHistorical`, or for a
 * container or access scope. Plain JSON with ids only, never text, names or
 * addresses.
 *
 * Pass it to `dispatchContentHistoricalMaintenance` in the transaction that
 * writes the record, or store it there and pass it to
 * `runContentHistoricalMaintenance` after the commit. It names the record, not
 * its state, which is read again when the work runs. Doing the work twice is
 * safe. Don't do it by emitting the record's `created` or `published` event,
 * which would announce it.
 */
export interface ContentHistoricalMaintenance {
  /**
   * The id of the content type, such as `forum.topic`, or of the container
   * collection, such as `forum.forums`.
   */
  contentTypeId: string;
  /** The record's or container's id as text, for every id strategy. */
  itemId: string;
  /** The plugin that registers the content type. */
  pluginId: string;
  /** The version of this shape. */
  v: 1;
  /** Empty when nothing is left. */
  work: ContentHistoricalWork[];
}

/**
 * What `createHistorical` returns. Not a `ContentEditorialOutcome` on purpose:
 * `contentEditorialEffects` would announce the record as new. In a long
 * import, keep the ids and `maintenance` and let go of `row`.
 */
export interface ContentHistoricalOutcome<TDefinition> {
  /** What to do after the commit. */
  maintenance: ContentHistoricalMaintenance;
  /** `null` for a content type without `editorial`. */
  revisionId: null | number;
  row: ContentSelect<TDefinition>;
}

/**
 * Stores what the ordinary follow-ups of a create would have derived and a
 * later edit relies on, in the transaction of the create, and says what is
 * left. It reaches nobody: no event, no queue task, no notification.
 */
export const recordContentHistoricalEffects = async (
  c: Context,
  tx: ContentDatabase,
  {
    definition,
    historical,
    row,
  }: {
    definition: AnyContentTypeDefinition;
    historical: ResolvedContentHistoricalState;
    row: Record<string, unknown>;
  },
): Promise<ContentHistoricalMaintenance> => {
  const { columns, pluginId, published } = historical;
  const itemId: ContentId = requireContentId(
    definition.idStrategy,
    row.id,
    definition.id,
  );

  // Hidden records included: showing one again syncs its mentions. A draft has
  // none yet, like any other draft, and mentions when it is first published.
  if (published) {
    await recordContentMentionBaseline(c, tx, {
      definition,
      itemId,
      pluginId,
      row,
    });
  }

  // An ordinary close writes this entry from its event.
  if (columns.closedAt instanceof Date) {
    await recordContentActivity(c, {
      action: "closed",
      actorId: typeof columns.closedBy === "number" ? columns.closedBy : null,
      contentTypeId: definition.id,
      createdAt: columns.closedAt,
      itemId,
      pluginId: CONTENT_ACTIVITY_CORE_PLUGIN_ID,
      tx,
    });
  }

  return historicalMaintenanceOf(definition, { itemId, pluginId, row });
};

/**
 * {@link recordContentHistoricalEffects} for a record that `updateHistorical`
 * corrected. Its dates, and the entry of its close, are stored already.
 */
export const recordContentHistoricalCorrection = async (
  c: Context,
  tx: ContentDatabase,
  {
    changedFields,
    definition,
    itemId,
    pluginId,
    row,
  }: {
    changedFields: readonly string[];
    definition: AnyContentTypeDefinition;
    itemId: ContentId;
    pluginId: string;
    row: Record<string, unknown>;
  },
): Promise<ContentHistoricalMaintenance> => {
  const mentions = new Set(contentMentionFields(definition));
  if (
    row.status === "published" &&
    changedFields.some(name => mentions.has(name))
  ) {
    await recordContentMentionBaseline(c, tx, {
      definition,
      itemId,
      pluginId,
      replace: true,
      row,
    });
  }

  return historicalMaintenanceOf(definition, { itemId, pluginId, row });
};

/** What is left for a record as it is now. A hidden one has no public reads. */
const historicalMaintenanceOf = (
  definition: AnyContentTypeDefinition,
  {
    itemId,
    pluginId,
    row,
  }: { itemId: ContentId; pluginId: string; row: Record<string, unknown> },
): ContentHistoricalMaintenance => {
  const isPublic = contentPublicStateOf(definition, null, row)?.isPublic;

  return {
    contentTypeId: definition.id,
    itemId: contentIdKey(itemId),
    pluginId,
    v: 1,
    work: [
      // Without `publication` nobody knows, which counts as public here too.
      ...(isPublic === false ? [] : (["publicReads"] as const)),
      ...(definition.search.enabled ? (["search"] as const) : []),
    ],
  };
};
