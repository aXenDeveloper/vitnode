import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, count, eq, isNotNull, max, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { ContentTrashPriorState } from "../../../database/content-trash";
import type { ContentId } from "../../ids";
import type { ContentActor } from "../../revisions";
import type { ContentTrashCode } from "../../trash";
import type { AnyContentModel } from "../model";
import type { ContentDatabase } from "../service";

import { core_content_schedules } from "../../../database/content";
import { core_content_trash } from "../../../database/content-trash";
import { cascadingRelationsTo } from "../../approvals/server/cascade";
import { cancelContentSubmissions } from "../../approvals/server/submissions";
import { contentRelationTargetOf } from "../../containers/association";
import { resolveContentRowContainer } from "../../containers/server/policy";
import { ContentVersionConflict } from "../../errors";
import { contentIdKey, parseContentId } from "../../ids";
import { richTextToPlainText } from "../../rich-text/plain-text";
import { CONTENT_TRASH_CODES } from "../../trash-codes";
import { isContentTrashed } from "../../visibility";
import { contentAuditLabel, recordContentAudit } from "../audit";
import { contentFileFields } from "../files";
import { contentDefinitionOf } from "../model";
import { deleteContentRecord } from "../remove";

/** One record a Recycle Bin operation addresses. */
export interface ContentTrashTarget {
  model: AnyContentModel;
  /** The plugin that registered the content type. */
  pluginId: string;
}

/** The Recycle Bin entry of one trashed record, as `core_content_trash` holds it. */
export type ContentTrashEntryRow = typeof core_content_trash.$inferSelect;

/** Why a bin operation on one record did not happen. See `CONTENT_TRASH_CODES`. */
export class ContentTrashRefusal extends Error {
  constructor(code: ContentTrashCode, details: Record<string, unknown> = {}) {
    super(code);
    this.name = "ContentTrashRefusal";
    this.code = code;
    this.details = details;
  }

  readonly code: ContentTrashCode;
  readonly details: Record<string, unknown>;
}

/** What {@link trashContentRecord} did. */
export interface ContentTrashOutcome {
  /** `false` when the record was already in the bin: nothing moved, and its expiry stands. */
  changed: boolean;
  entry: ContentTrashEntryRow;
  /** The record after the transition, tombstone included. */
  row: Record<string, unknown>;
  /** Whether the record was on the public site just before. */
  wasPublic: boolean;
}

/** What {@link restoreTrashedContentRecord} did. */
export interface ContentUntrashOutcome {
  entry: ContentTrashEntryRow;
  /** Whether the record is back on the public site (it was before, and still may be). */
  isPublic: boolean;
  row: Record<string, unknown>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long a purge may hold an entry before another attempt may take it over.
 * A crashed worker leaves `purgeStartedAt` set; after this it no longer blocks.
 */
export const CONTENT_TRASH_PURGE_LEASE_MS = 15 * 60 * 1000;

const columnsOf = (model: AnyContentModel): Record<string, PgColumn> =>
  model.columns as Record<string, PgColumn>;

const assertTrashEnabled = (model: AnyContentModel): void => {
  if (!contentDefinitionOf(model).trash.enabled) {
    throw new ContentTrashRefusal(CONTENT_TRASH_CODES.forbidden, {
      reason: "trash_disabled",
    });
  }
};

const lockRow = async (
  tx: ContentDatabase,
  model: AnyContentModel,
  id: ContentId,
): Promise<null | Record<string, unknown>> => {
  const table: PgTable = model.table;
  const [row] = (await tx
    .select()
    .from(table)
    .where(eq(columnsOf(model).id, id as never))
    .limit(1)
    .for("update")) as Record<string, unknown>[];

  return row ?? null;
};

const priorStateOf = (
  row: Record<string, unknown>,
): ContentTrashPriorState => ({
  closed: row.closedAt !== null && row.closedAt !== undefined,
  hidden: row.hiddenAt !== null && row.hiddenAt !== undefined,
  status: typeof row.status === "string" ? row.status : null,
});

/** The thread root, or `null` for a record that answers none. */
const parentOf = (
  model: AnyContentModel,
  row: Record<string, unknown>,
): null | { contentTypeId: string; itemId: ContentId } => {
  const definition = contentDefinitionOf(model);
  if (!definition.thread.enabled) return null;
  const descriptor = definition.fields[definition.thread.rootField];
  if (descriptor?.kind !== "relation" || descriptor.self) return null;
  const value = row[definition.thread.rootField];
  if (typeof value !== "number" && typeof value !== "string") return null;

  return { contentTypeId: descriptor.target().id, itemId: value };
};

const TITLE_MAX = 255;

const titleOf = async (
  c: Context,
  tx: ContentDatabase,
  model: AnyContentModel,
  id: ContentId,
  row: Record<string, unknown>,
): Promise<string> => {
  const definition = contentDefinitionOf(model);
  let label = contentAuditLabel(definition, row);
  if (label === null && definition.localization.enabled) {
    const translation = (await model
      .translationService?.(c)
      .findByLocale(id, definition.localization.defaultLocale, {
        tx,
      })) as null | Record<string, unknown> | undefined;
    label = contentAuditLabel(definition, translation ?? null);
  }

  // A slug says nothing to a person scanning the bin (`comment-8f3a`): a reply
  // is recognised by the first words of what it said.
  const titleField = definition.admin.titleField;
  if (titleField !== null && definition.fields[titleField]?.kind === "slug") {
    const body = Object.entries(definition.fields).find(
      ([, field]) => field.kind === "richText" && !field.localized,
    );
    const text = body ? richTextToPlainText(row[body[0]] as never) : "";
    if (text.trim() !== "") label = text.trim().replace(/\s+/g, " ");
  }

  return (label ?? "").slice(0, TITLE_MAX);
};

const readEntry = async (
  tx: ContentDatabase,
  contentTypeId: string,
  itemId: ContentId,
  { forUpdate = false }: { forUpdate?: boolean } = {},
): Promise<ContentTrashEntryRow | null> => {
  const query = tx
    .select()
    .from(core_content_trash)
    .where(
      and(
        eq(core_content_trash.contentTypeId, contentTypeId),
        eq(core_content_trash.itemId, contentIdKey(itemId)),
      ),
    )
    .limit(1);
  const [entry] = forUpdate ? await query.for("update") : await query;

  return entry ?? null;
};

const isPurgeLeaseHeld = (entry: ContentTrashEntryRow | null): boolean =>
  entry?.purgeStartedAt instanceof Date &&
  Date.now() - entry.purgeStartedAt.getTime() < CONTENT_TRASH_PURGE_LEASE_MS;

/**
 * Whether a record `row` is deleted with (an `onDelete: "cascade"` relation)
 * is being purged right now. That purge counted its dependents when it was
 * claimed; trashing `row` before the delete runs would give it a deadline the
 * cascade then ignores. Locks each such entry, so a claim still in progress
 * commits first and a claim that comes later counts `row` as trashed.
 */
const isCascadeParentPurging = async (
  tx: ContentDatabase,
  model: AnyContentModel,
  row: Record<string, unknown>,
): Promise<boolean> => {
  for (const [name, field] of Object.entries(
    contentDefinitionOf(model).fields,
  )) {
    if (
      field.kind !== "relation" ||
      field.multiple ||
      field.onDelete !== "cascade"
    ) {
      continue;
    }
    const target = contentRelationTargetOf(field);
    const value = row[name];
    if (!target || (typeof value !== "number" && typeof value !== "string")) {
      continue;
    }
    const entry = await readEntry(tx, target.id, value, { forUpdate: true });
    if (isPurgeLeaseHeld(entry)) return true;
  }

  return false;
};

/**
 * Moves one record to the Recycle Bin, atomically: the record's tombstone
 * and its bin entry are written in one transaction, under the record's row
 * lock. Idempotent - a record already in the bin is returned unchanged, with
 * its original expiry, so a retry never extends retention.
 *
 * In the same transaction it pauses the record (an editorial type's version
 * moves, so an editor holding the old one gets a conflict; every write is
 * refused while it is trashed), cancels pending scheduled publications and
 * pending approval submissions of the record, and records `content.trashed`
 * in the audit log. Status, `publishedAt`, `hiddenAt` and `closedAt` are left
 * as they are. Effects (event, caches, search, live room) are
 * {@link contentTrashEffects}, run after the commit. Server-only.
 *
 * @throws {ContentVersionConflict} When `expectedVersion` no longer matches.
 * @returns `null` when no such record exists, or when a record it is deleted
 * with is being purged: it goes with that purge.
 */
export const trashContentRecord = async (
  c: Context,
  { model, pluginId }: ContentTrashTarget,
  id: ContentId,
  {
    actor,
    expectedVersion,
    reason = null,
  }: {
    actor: ContentActor;
    expectedVersion?: number;
    reason?: null | string;
  },
): Promise<ContentTrashOutcome | null> => {
  assertTrashEnabled(model);
  const definition = contentDefinitionOf(model);
  const columns = columnsOf(model);
  const table: PgTable = model.table;

  return await c.get("db").transaction(async tx => {
    const current = await lockRow(tx, model, id);
    if (!current) return null;

    if (isContentTrashed(current)) {
      const entry = await readEntry(tx, definition.id, id);
      if (entry) {
        return { changed: false, entry, row: current, wasPublic: false };
      }
      // A tombstone without its entry - written before the bin existed, or by
      // hand. Re-create the entry from the tombstone rather than move the clock.
    }

    if (await isCascadeParentPurging(tx, model, current)) return null;

    if (
      expectedVersion !== undefined &&
      definition.editorial.enabled &&
      current.version !== expectedVersion
    ) {
      throw new ContentVersionConflict({
        contentTypeId: definition.id,
        currentVersion: Number(current.version),
        expectedVersion,
        itemId: id,
      });
    }

    const already = isContentTrashed(current);
    const trashedAt = already ? (current.trashedAt as Date) : new Date();
    const expiresAt =
      already && current.trashExpiresAt instanceof Date
        ? current.trashExpiresAt
        : new Date(
            trashedAt.getTime() + definition.trash.retentionDays * DAY_MS,
          );
    const operationId =
      already && typeof current.trashOperationId === "string"
        ? current.trashOperationId
        : randomUUID();

    const [row] = (await tx
      .update(table)
      .set({
        trashedAt,
        trashedBy: already ? current.trashedBy : actor.userId,
        trashExpiresAt: expiresAt,
        trashOperationId: operationId,
        ...(definition.editorial.enabled
          ? { version: sql`${columns.version} + 1` }
          : {}),
      })
      .where(eq(columns.id, id as never))
      .returning()) as Record<string, unknown>[];

    // A scheduled publish that fired after the restore would be a revival
    // nobody asked for. Cancelled, never resumed: a restore keeps them so.
    if (definition.editorial.scheduling.enabled) {
      await tx
        .update(core_content_schedules)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(core_content_schedules.pluginId, pluginId),
            eq(core_content_schedules.contentTypeId, definition.id),
            eq(core_content_schedules.itemId, contentIdKey(id)),
            eq(core_content_schedules.status, "pending"),
          ),
        );
    }
    // A pending edit or creation of this record cannot be approved into a
    // record that is in the bin. Submissions of its replies stay pending: the
    // replies are hidden with their parent and come back with it.
    await cancelContentSubmissions(tx, definition, id);

    const container = await resolveContentRowContainer(
      c,
      tx,
      definition,
      current,
    );
    const parent = parentOf(model, current);
    const title = await titleOf(c, tx, model, id, current);

    const [entry] = await tx
      .insert(core_content_trash)
      .values({
        containerDefinitionId: container?.container.definitionId ?? null,
        containerId: container?.container.id ?? null,
        contentTypeId: definition.id,
        expiresAt,
        itemId: contentIdKey(id),
        operationId,
        parentContentTypeId: parent?.contentTypeId ?? null,
        parentItemId: parent ? contentIdKey(parent.itemId) : null,
        pluginId,
        priorState: priorStateOf(current),
        reason,
        title,
        trashedAt,
        trashedBy: (row.trashedBy as null | number | undefined) ?? null,
      })
      .returning();

    await recordContentAudit(c, tx, {
      action: "trashed",
      actor,
      definition,
      itemId: id,
      label: title || null,
      metadata: {
        expiresAt: expiresAt.toISOString(),
        operationId,
        ...(reason ? { reason } : {}),
      },
      pluginId,
    });

    return {
      changed: true,
      entry,
      row,
      wasPublic: isRowPublicIgnoringTrash(current),
    };
  });
};

const isRowPublicIgnoringTrash = (row: Record<string, unknown>): boolean => {
  if (row.deletedAt !== null && row.deletedAt !== undefined) return false;
  if (row.hiddenAt !== null && row.hiddenAt !== undefined) return false;
  if (row.status !== undefined && row.status !== "published") return false;
  const publishedAt = row.publishedAt;
  if (publishedAt === undefined) return true;

  return publishedAt instanceof Date && publishedAt.getTime() <= Date.now();
};

/**
 * Brings one record back from the Recycle Bin with every column it had: the
 * tombstone and the bin entry go in one transaction, and status,
 * `publishedAt`, visibility and close state are whatever they were before.
 * Cancelled schedules stay cancelled. Not a publication: no `published` or
 * `created` event, so no new-content notification, reward or follow.
 *
 * Refused, with a {@link ContentTrashRefusal}, when the record is not in the
 * bin (`notTrashed`), a purge holds it (`purging`), `operationId` names an
 * older trash (`stale`), or its thread root is still trashed
 * (`parentTrashed`). Slugs, files and relations need no recheck: a trashed
 * record keeps its slug and its foreign keys, so nothing else could take or
 * remove them in the meantime. Server-only.
 */
export const restoreTrashedContentRecord = async (
  c: Context,
  { model, pluginId }: ContentTrashTarget,
  id: ContentId,
  { actor, operationId }: { actor: ContentActor; operationId?: string },
): Promise<ContentUntrashOutcome> => {
  assertTrashEnabled(model);
  const definition = contentDefinitionOf(model);
  const columns = columnsOf(model);
  const table: PgTable = model.table;

  return await c.get("db").transaction(async tx => {
    const current = await lockRow(tx, model, id);
    if (!current) throw new ContentTrashRefusal(CONTENT_TRASH_CODES.notFound);
    if (!isContentTrashed(current)) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.notTrashed);
    }
    if (operationId !== undefined && current.trashOperationId !== operationId) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.stale);
    }

    const entry = await readEntry(tx, definition.id, id, { forUpdate: true });
    if (
      entry?.purgeStartedAt &&
      Date.now() - entry.purgeStartedAt.getTime() < CONTENT_TRASH_PURGE_LEASE_MS
    ) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.purging);
    }

    const parent = parentOf(model, current);
    if (parent) {
      const parentEntry = await readEntry(
        tx,
        parent.contentTypeId,
        parent.itemId,
      );
      if (parentEntry) {
        throw new ContentTrashRefusal(CONTENT_TRASH_CODES.parentTrashed, {
          parent: {
            contentTypeId: parent.contentTypeId,
            entryId: parentEntry.id,
            title: parentEntry.title,
          },
        });
      }
    }

    const [row] = (await tx
      .update(table)
      .set({
        trashedAt: null,
        trashedBy: null,
        trashExpiresAt: null,
        trashOperationId: null,
        ...(definition.editorial.enabled
          ? { version: sql`${columns.version} + 1` }
          : {}),
      })
      .where(eq(columns.id, id as never))
      .returning()) as Record<string, unknown>[];

    const restoredOperation =
      typeof current.trashOperationId === "string"
        ? current.trashOperationId
        : (entry?.operationId ?? "");
    const removed = entry
      ? (
          await tx
            .delete(core_content_trash)
            .where(eq(core_content_trash.id, entry.id))
            .returning()
        )[0]
      : undefined;

    await recordContentAudit(c, tx, {
      action: "untrashed",
      actor,
      definition,
      itemId: id,
      label: entry && entry.title !== "" ? entry.title : null,
      metadata: { operationId: restoredOperation },
      pluginId,
    });

    return {
      entry:
        removed ??
        ({
          containerDefinitionId: null,
          containerId: null,
          contentTypeId: definition.id,
          expiresAt: (current.trashExpiresAt as Date | null) ?? new Date(),
          id: 0,
          itemId: contentIdKey(id),
          operationId: restoredOperation,
          parentContentTypeId: null,
          parentItemId: null,
          pluginId,
          priorState: priorStateOf(current),
          purgeAttempts: 0,
          purgeError: null,
          purgeFailedAt: null,
          purgeStartedAt: null,
          reason: null,
          title: "",
          trashedAt: current.trashedAt as Date,
          trashedBy: (current.trashedBy as null | number) ?? null,
        } satisfies ContentTrashEntryRow),
      isPublic: isRowPublicIgnoringTrash(row),
      row,
    };
  });
};

/** One content type a purge would take records of with it. */
export interface ContentTrashImpactDependent {
  contentTypeId: string;
  /** Every record of this type the purge deletes through a cascading relation. */
  count: number;
  /** The latest of their own expiries, or `null` when none is trashed on its own. */
  latestExpiry: Date | null;
  /** How many of those are in the bin on their own, with their own expiry. */
  trashed: number;
}

/** What a permanent purge of one record would take with it. */
export interface ContentTrashImpact {
  /** Records deleted with it through `onDelete: "cascade"` relations, by type. */
  dependents: ContentTrashImpactDependent[];
  /** The sum of `dependents[].count`: what the confirmation shows and echoes back. */
  descendantCount: number;
  /** Replies answering this one directly; they move to the top of the thread. */
  orphanedReplies: number;
  /**
   * File fields that hold a file. Purging never deletes a file: it stays in
   * the file library, pinned by the history that still references it.
   */
  retainedFiles: number;
}

/**
 * Counts what purging `id` would delete with it: records of other types whose
 * cascading relation points at it (a topic's comments), how many of those are
 * in the bin on their own, the replies a purged reply leaves at the top of its
 * thread, and the files that stay. Bounded to one query per dependent type.
 * Server-only.
 */
export const contentTrashImpact = async (
  c: Context,
  { model }: Pick<ContentTrashTarget, "model">,
  id: ContentId,
  db: ContentDatabase = c.get("db"),
): Promise<ContentTrashImpact> => {
  const definition = contentDefinitionOf(model);
  const models = (
    (c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]
  ).map(entry => entry.model);

  const dependents: ContentTrashImpactDependent[] = [];
  for (const relation of cascadingRelationsTo(models, definition.id)) {
    const dependentColumns = columnsOf(relation.model);
    const trashedAt = dependentColumns.trashedAt;
    const [totals] = await db
      .select({
        count: count(),
        latestExpiry: trashedAt
          ? max(dependentColumns.trashExpiresAt)
          : sql<null>`null`,
        trashed: trashedAt
          ? sql<number>`count(${trashedAt})::int`
          : sql<number>`0`,
      })
      .from(relation.model.table)
      .where(eq(relation.column, id as never));
    const total = totals?.count ?? 0;
    if (total === 0) continue;
    dependents.push({
      contentTypeId: relation.contentTypeId,
      count: total,
      latestExpiry:
        totals?.latestExpiry instanceof Date
          ? totals.latestExpiry
          : typeof totals?.latestExpiry === "string"
            ? new Date(totals.latestExpiry)
            : null,
      trashed: totals?.trashed ?? 0,
    });
  }

  let orphanedReplies = 0;
  if (definition.thread.enabled) {
    const columns = columnsOf(model);
    const [answers] = await db
      .select({ count: count() })
      .from(model.table)
      .where(eq(columns[definition.thread.parentField], id as never));
    orphanedReplies = answers?.count ?? 0;
  }

  const fileFields = Object.entries(contentFileFields(definition)).filter(
    ([, field]) => !field.multiple,
  );
  let retainedFiles = 0;
  if (fileFields.length > 0) {
    const columns = columnsOf(model);
    const [row] = (await db
      .select(
        Object.fromEntries(
          fileFields.map(([name]) => [name, columns[name]]),
        ) as Record<string, PgColumn>,
      )
      .from(model.table)
      .where(eq(columns.id, id as never))
      .limit(1)) as Record<string, unknown>[];
    retainedFiles = row
      ? Object.values(row).filter(value => value !== null).length
      : 0;
  }

  return {
    dependents,
    descendantCount: dependents.reduce((sum, item) => sum + item.count, 0),
    orphanedReplies,
    retainedFiles,
  };
};

/**
 * Permanently deletes one trashed record through the engine's own deletion
 * path (`deleteContentRecord`: the final revision, cancelled submissions,
 * follows, views, reactions, search documents, live room and the `deleted`
 * event), then removes its bin entry and the entries of the dependents the
 * database deleted with it.
 *
 * The entry is claimed first, in its own transaction that rechecks
 * everything under the row lock: the record still carries `operationId` (a
 * job that outlived a restore and a re-trash finds another id and stops with
 * `stale`), the entry has expired when `requireExpired` (the retention
 * worker), no other purge holds it, and - when `expectedDescendants` is given
 * - the impact the person confirmed is still the impact. While claimed, a
 * restore is refused. A failed delete releases the claim and records the
 * error on the entry, where the bin shows it and the worker retries it.
 * Server-only.
 *
 * @throws {ContentTrashRefusal} With the code of the check that failed.
 */
export const purgeTrashedContentRecord = async (
  c: Context,
  { model, pluginId }: ContentTrashTarget,
  id: ContentId,
  {
    expectedDescendants,
    operationId,
    requireExpired = false,
  }: {
    expectedDescendants?: number;
    operationId: string;
    requireExpired?: boolean;
  },
): Promise<{ descendantCount: number }> => {
  assertTrashEnabled(model);
  const definition = contentDefinitionOf(model);

  const claim = await c.get("db").transaction(async tx => {
    const current = await lockRow(tx, model, id);
    const claimed = await readEntry(tx, definition.id, id, { forUpdate: true });
    if (!claimed || claimed.operationId !== operationId) {
      throw new ContentTrashRefusal(
        claimed ? CONTENT_TRASH_CODES.stale : CONTENT_TRASH_CODES.notFound,
      );
    }
    if (!current) {
      // The record went some other way - a container delete, say. The entry
      // has nothing left to point at.
      // Returned, not thrown, so the cleanup commits.
      await tx
        .delete(core_content_trash)
        .where(eq(core_content_trash.id, claimed.id));

      return null;
    }
    if (
      !isContentTrashed(current) ||
      current.trashOperationId !== operationId
    ) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.stale);
    }
    if (isPurgeLeaseHeld(claimed)) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.purging);
    }
    const now = Date.now();
    if (requireExpired && claimed.expiresAt.getTime() > now) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.notExpired);
    }

    const impact = await contentTrashImpact(c, { model }, id, tx);
    if (
      expectedDescendants !== undefined &&
      impact.descendantCount !== expectedDescendants
    ) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.impactChanged, {
        descendantCount: impact.descendantCount,
      });
    }
    // The worker never cascades past a dependent that is in the bin on its
    // own with a later deadline: the parent waits for it.
    if (requireExpired) {
      const later = impact.dependents.find(
        dependent =>
          dependent.latestExpiry !== null &&
          dependent.latestExpiry.getTime() > now,
      );
      if (later) {
        throw new ContentTrashRefusal(CONTENT_TRASH_CODES.notExpired, {
          waitsFor: later.contentTypeId,
        });
      }
    }

    const [held] = await tx
      .update(core_content_trash)
      .set({
        purgeAttempts: sql`${core_content_trash.purgeAttempts} + 1`,
        purgeStartedAt: new Date(),
      })
      .where(eq(core_content_trash.id, claimed.id))
      .returning();

    return { entry: held, impact };
  });
  if (!claim) throw new ContentTrashRefusal(CONTENT_TRASH_CODES.notFound);
  const { entry, impact } = claim;

  try {
    await deleteContentRecord(c, { model, pluginId }, id);
  } catch (error) {
    const code =
      error instanceof Error && /409|referenced/i.test(error.message)
        ? CONTENT_TRASH_CODES.referenced
        : "CONTENT_TRASH_PURGE_FAILED";
    await c
      .get("db")
      .update(core_content_trash)
      .set({
        purgeError: code,
        purgeFailedAt: new Date(),
        purgeStartedAt: null,
      })
      .where(eq(core_content_trash.id, entry.id));
    if (code === CONTENT_TRASH_CODES.referenced) {
      throw new ContentTrashRefusal(CONTENT_TRASH_CODES.referenced);
    }
    throw error;
  }

  await c.get("db").transaction(async tx => {
    await tx
      .delete(core_content_trash)
      .where(eq(core_content_trash.id, entry.id));
    // Dependents trashed on their own went with it through the cascade.
    await tx
      .delete(core_content_trash)
      .where(
        and(
          eq(core_content_trash.parentContentTypeId, definition.id),
          eq(core_content_trash.parentItemId, contentIdKey(id)),
        ),
      );
  });

  return { descendantCount: impact.descendantCount };
};

/**
 * Reads the bin entries whose content type is not registered any more - an
 * uninstalled plugin. They are never purged or restored: their tables may be
 * gone. The bin lists them so somebody can decide.
 */
export const isRegisteredTrashType = (
  c: Context,
  contentTypeId: string,
): boolean =>
  ((c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]).some(
    entry => entry.model.definition.id === contentTypeId,
  );

/** Parses a bin entry's `itemId` key back into the content type's id. */
export const trashEntryContentId = (
  model: AnyContentModel,
  itemId: string,
): ContentId | null =>
  parseContentId(contentDefinitionOf(model).idStrategy, itemId);

/** Whether a record row has a tombstone; a filter for bulk reads. */
export const trashedCondition = (model: AnyContentModel) => {
  const trashedAt = columnsOf(model).trashedAt;

  return trashedAt ? isNotNull(trashedAt) : sql`false`;
};
