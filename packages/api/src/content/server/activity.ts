import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, desc, eq, inArray } from "drizzle-orm";

import type { ContentAccessScopeRef } from "../access/server/source";
import type { ContentActivityEntry, ContentActivityPlace } from "../activity";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { ContentDatabase } from "./service";

import { core_content_activity } from "../../database/content-activity";
import { core_content_containers } from "../../database/content-containers";
import { describeError } from "../../lib/error-details";
import { loadPublicPeople } from "../../lib/public-people";
import { flagsForAccessGroups } from "../access/server/decide";
import { findContentAccessFamily } from "../access/server/families";
import {
  CONTENT_ACTIVITY_CORE_PLUGIN_ID,
  CONTENT_ACTIVITY_MAX_ENTRIES,
  zodContentActivityMoved,
} from "../activity";
import { contentIdKey } from "../ids";
import { loadActiveContentTags } from "../tags/server/associations";
import { contentTagIdsOf } from "../tags/server/store";
import { resolveContentActor } from "./actor";
import { logContentFailure } from "./effects-log";
import { contentDefinitionOf, findContentModel } from "./model";
import { isContentBaseRowPublic } from "./visibility";

/**
 * Whether some content type keeps a comment thread under records of
 * `contentTypeId`. Only those records record activity: nobody reads it
 * anywhere else.
 */
export const isContentThreadRoot = (
  c: Context,
  contentTypeId: string,
): boolean =>
  (c.get("core")?.contentModels ?? []).some(({ model }) => {
    const { definition } = model as { definition: AnyContentTypeDefinition };
    if (!definition.thread.enabled) return false;
    const root = definition.fields[definition.thread.rootField];

    return root?.kind === "relation" && root.target().id === contentTypeId;
  });

/**
 * Records one thing that happened to a record, for the timeline its comment
 * thread shows between the comments. Pass `tx` to write it in the change's
 * own transaction; without it, call it after the commit and before expiring
 * the record's cached pages. A no-op unless some content type keeps a thread
 * under the record. Everything in `data` is shown to every reader of the
 * record: names and ids, never a reason or anything private. Server-only.
 *
 * @example
 * ```ts
 * await recordContentActivity(c, {
 *   action: "pinned",
 *   actorId: user.id,
 *   contentTypeId: topicContent.definition.id,
 *   itemId: topicId,
 *   pluginId: manifest.id,
 * });
 * ```
 */
export const recordContentActivity = async (
  c: Context,
  {
    action,
    actorId,
    contentTypeId,
    createdAt,
    data = {},
    itemId,
    pluginId,
    tx,
  }: {
    /** Unique within `pluginId`, such as `"pinned"`. At most 64 characters. */
    action: string;
    /** Who did it; `null` for the system. */
    actorId: null | number;
    contentTypeId: string;
    /** When it happened, for something older. Now when left out. */
    createdAt?: Date;
    data?: Record<string, unknown>;
    itemId: ContentId;
    /** The plugin that defines `action` and renders it. */
    pluginId: string;
    tx?: ContentDatabase;
  },
): Promise<void> => {
  if (!isContentThreadRoot(c, contentTypeId)) return;

  await (tx ?? c.get("db")).insert(core_content_activity).values({
    action,
    actorId,
    contentTypeId,
    createdAt,
    data,
    itemId: contentIdKey(itemId),
    pluginId,
  });
};

/**
 * Records what an update of a thread's root moved that readers see: a new
 * title (`admin.titleField`) and added or removed active tags. A no-op while
 * the root is a draft, scheduled or hidden: readers never saw what it was
 * called then. Inside the update's transaction. Server-only.
 */
export const recordContentUpdateActivity = async (
  c: Context,
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  {
    after,
    before,
    changedFields,
    itemId,
    tagsAfter,
    tagsBefore,
  }: {
    after: Record<string, unknown>;
    before: Record<string, unknown>;
    changedFields: readonly string[];
    itemId: ContentId;
    /** The tag ids the update wrote; left out when it wrote none. */
    tagsAfter?: unknown;
    tagsBefore?: unknown;
  },
): Promise<void> => {
  if (!isContentThreadRoot(c, definition.id)) return;
  if (!isContentBaseRowPublic(before)) return;
  const actorId = resolveContentActor(c).userId;
  const base = {
    actorId,
    contentTypeId: definition.id,
    itemId,
    pluginId: CONTENT_ACTIVITY_CORE_PLUGIN_ID,
    tx,
  };

  const titleField = definition.admin.titleField;
  if (titleField !== null && changedFields.includes(titleField)) {
    const from = before[titleField];
    const to = after[titleField];
    if (typeof from === "string" && typeof to === "string" && from !== to) {
      await recordContentActivity(c, {
        ...base,
        action: "renamed",
        data: { from, to },
      });
    }
  }

  if (tagsAfter !== undefined) {
    const was = new Set(contentTagIdsOf(tagsBefore));
    const now = new Set(contentTagIdsOf(tagsAfter));
    const [added, removed] = await Promise.all([
      loadActiveContentTags(tx, [...now.difference(was)]),
      loadActiveContentTags(tx, [...was.difference(now)]),
    ]);
    if (added.size > 0 || removed.size > 0) {
      await recordContentActivity(c, {
        ...base,
        action: "tags_changed",
        data: { added: [...added.values()], removed: [...removed.values()] },
      });
    }
  }
};

const containerPlaces = async (
  c: Context,
  ids: readonly (number | string)[],
): Promise<ContentActivityPlace[]> => {
  const numeric = ids.filter((id): id is number => typeof id === "number");
  const rows =
    numeric.length === 0
      ? []
      : await c
          .get("db")
          .select({
            id: core_content_containers.id,
            name: core_content_containers.name,
          })
          .from(core_content_containers)
          .where(inArray(core_content_containers.id, numeric));
  const names = new Map(rows.map(row => [row.id, row.name]));

  return ids.map(id => ({
    id,
    label: typeof id === "number" ? (names.get(id) ?? null) : null,
  }));
};

/**
 * Records `closed`, `reopened` and `moved` from the event a write emits,
 * after its commit. Called by `emitContentEvent` before it expires cached
 * pages; a failure is logged, never thrown - the write has committed.
 */
export const recordContentEventActivity = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  action: string,
  payload: Record<string, unknown>,
): Promise<void> => {
  if (action !== "closed" && action !== "reopened" && action !== "moved") {
    return;
  }
  const id = payload.contentId;
  if (typeof id !== "number" && typeof id !== "string") return;
  if (!isContentThreadRoot(c, definition.id)) return;

  const actorId =
    typeof payload.actorUserId === "number" ? payload.actorUserId : null;

  try {
    let data: Record<string, unknown> = {};
    if (action === "moved") {
      const from = Array.isArray(payload.from)
        ? (payload.from as (number | string)[])
        : [];
      const to = payload.to as number | string;
      const isContainer =
        definition.move.field !== null &&
        definition.fields[definition.move.field]?.kind === "container";
      const places = isContainer
        ? await containerPlaces(c, [...from, to])
        : [...from, to].map(place => ({ id: place, label: null }));
      data = { from: places.slice(0, -1), to: places.at(-1) };
    }

    await recordContentActivity(c, {
      action,
      actorId,
      contentTypeId: definition.id,
      data,
      itemId: id,
      pluginId: CONTENT_ACTIVITY_CORE_PLUGIN_ID,
    });
  } catch (error) {
    await logContentFailure(
      c,
      `Recording the ${action} activity of ${definition.id} ${String(id)} failed: ${describeError(error)}`,
    );
  }
};

/** Removes a deleted record's activity, inside the deleting transaction. */
export const deleteContentActivity = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
): Promise<void> => {
  await tx
    .delete(core_content_activity)
    .where(
      and(
        eq(core_content_activity.contentTypeId, definition.id),
        eq(core_content_activity.itemId, contentIdKey(itemId)),
      ),
    );
};

type ContainerRow = Pick<
  typeof core_content_containers.$inferSelect,
  "definitionId" | "id" | "name" | "slug" | "translations"
>;

/**
 * Leaves out names and tags a record had before readers could see it, which
 * older versions of the Content Engine recorded too.
 */
const withoutUnpublishedEdits = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
  rows: (typeof core_content_activity.$inferSelect)[],
): Promise<(typeof core_content_activity.$inferSelect)[]> => {
  const isEdit = ({ action, pluginId }: (typeof rows)[number]) =>
    pluginId === CONTENT_ACTIVITY_CORE_PLUGIN_ID &&
    (action === "renamed" || action === "tags_changed");
  if (!rows.some(isEdit)) return rows;

  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const [root] = await c
    .get("db")
    .select({ publishedAt: columns.publishedAt })
    .from(table)
    .where(eq(columns.id, itemId))
    .limit(1);
  const publishedAt = root?.publishedAt;

  return rows.filter(
    row =>
      !isEdit(row) ||
      (publishedAt instanceof Date && row.createdAt >= publishedAt),
  );
};

/**
 * The activity of one record, oldest first: the newest
 * {@link CONTENT_ACTIVITY_MAX_ENTRIES} entries, each actor as a public person
 * and the containers of `moved` entries named in `locale` when they still
 * exist. A container the current reader may not see is not named: it is left
 * out of `from`, and `to` has no label or slug. So is a deleted one of a
 * collection with access rules, whose own rules went with it. Check that the
 * reader may read the record first. Server-only.
 */
export const readContentActivity = async (
  c: Context,
  {
    contentTypeId,
    itemId,
    locale,
  }: { contentTypeId: string; itemId: ContentId; locale?: string },
): Promise<ContentActivityEntry[]> => {
  const db = c.get("db");
  const model = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  )?.model;
  const definition = model ? contentDefinitionOf(model) : undefined;
  const stored = (
    await db
      .select()
      .from(core_content_activity)
      .where(
        and(
          eq(core_content_activity.contentTypeId, contentTypeId),
          eq(core_content_activity.itemId, contentIdKey(itemId)),
        ),
      )
      .orderBy(
        desc(core_content_activity.createdAt),
        desc(core_content_activity.id),
      )
      .limit(CONTENT_ACTIVITY_MAX_ENTRIES)
  ).toReversed();
  if (stored.length === 0) return [];
  const rows = model
    ? await withoutUnpublishedEdits(c, model, itemId, stored)
    : stored;

  const containerIds = new Set<number>();
  for (const row of rows) {
    if (row.action !== "moved") continue;
    const moved = zodContentActivityMoved.safeParse(row.data);
    if (!moved.success) continue;
    for (const place of [...moved.data.from, moved.data.to]) {
      if (typeof place.id === "number") containerIds.add(place.id);
    }
  }
  const [people, containers] = await Promise.all([
    loadPublicPeople(
      c,
      rows.map(row => row.actorId),
    ),
    containerIds.size === 0
      ? Promise.resolve<ContainerRow[]>([])
      : db
          .select({
            definitionId: core_content_containers.definitionId,
            id: core_content_containers.id,
            name: core_content_containers.name,
            slug: core_content_containers.slug,
            translations: core_content_containers.translations,
          })
          .from(core_content_containers)
          .where(inArray(core_content_containers.id, [...containerIds])),
  ]);
  const byContainer = new Map(containers.map(row => [row.id, row] as const));
  const flags = await flagsForAccessGroups(
    c,
    new Map(
      containers.map(
        ({ definitionId, id }): [number, ContentAccessScopeRef[]] => [
          id,
          findContentAccessFamily(c, definitionId)
            ? [{ family: definitionId, scopeId: String(id) }]
            : [],
        ],
      ),
    ),
  );
  const restricted = Object.values(definition?.fields ?? {}).some(
    field => field.kind === "container" && field.definition.access.enabled,
  );
  /** The place as this reader may know it; `null` when they may not. */
  const placeOf = (
    stored: ContentActivityPlace,
  ): ContentActivityPlace | null => {
    const now =
      typeof stored.id === "number" ? byContainer.get(stored.id) : undefined;
    if (!now) return restricted ? null : { ...stored, slug: null };
    if (!flags.get(now.id)?.canView) return null;
    const translated = locale ? now.translations[locale] : undefined;

    return {
      id: stored.id,
      label: translated?.name ?? now.name,
      slug: translated?.slug ?? now.slug,
    };
  };

  return rows.map(row => {
    const moved =
      row.action === "moved" && row.pluginId === CONTENT_ACTIVITY_CORE_PLUGIN_ID
        ? zodContentActivityMoved.safeParse(row.data)
        : null;

    return {
      action: row.action,
      actor: row.actorId === null ? null : (people.get(row.actorId) ?? null),
      createdAt: row.createdAt.toISOString(),
      data: moved?.success
        ? {
            from: moved.data.from.flatMap(place => placeOf(place) ?? []),
            to: placeOf(moved.data.to) ?? {
              id: moved.data.to.id,
              label: null,
              slug: null,
            },
          }
        : row.data,
      id: row.id,
      pluginId: row.pluginId,
    };
  });
};
