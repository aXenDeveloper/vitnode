import type { SQL } from "drizzle-orm";
import type {
  PgColumn,
  PgTable,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, ne, sql } from "drizzle-orm";

import type { ContentId, ContentIdOf } from "../ids";
import type {
  ContentActor,
  ContentRevisionOperation,
  ContentRevisionSnapshot,
} from "../revisions";
import type { ContentSchemas } from "../schemas";
import type {
  AnyContentTypeDefinition,
  ContentChangedPath,
  ContentCreateInput,
  ContentFieldsOf,
  ContentInnerFieldsOf,
  ContentLocalizedValues,
  ContentReferenceIdOf,
  ContentRelationCollectionName,
  ContentRepeatableFieldName,
  ContentRepeatableInputRow,
  ContentRepeatableRow,
  ContentSelect,
  ContentTagValues,
  ContentUpdateInput,
  ContentValuesOf,
} from "../types";
import type { ContentVisibilityAction } from "../visibility";
import type { ContentAuditWrite } from "./audit";
import type { ContentDeliveryOutcome } from "./delivery-writes";
import type {
  ContentDuplicateDependencies,
  ContentEditorialDuplicationMethods,
} from "./duplicate";
import type { ContentHeldFilesOptions } from "./files";
import type { ContentHistoricalOutcome } from "./historical-effects";
import type {
  ContentHistoricalCreateOptions,
  ResolvedContentHistoricalState,
} from "./historical-state";
import type {
  ContentHistoricalUpdateOptions,
  ContentHistoricalUpdateResult,
} from "./historical-update";
import type { ContentPublicState } from "./page-cache";
import type { ContentRevisionsModel } from "./revisions-model";
import type { ContentSchedulesModel } from "./schedules-model";
import type { ContentDatabase } from "./service";
import type { ContentTranslationEditorialService } from "./translation-editorial-service";
import type { ContentTranslationModel } from "./translation-model";
import type { ContentProvenanceTables } from "./types";
import type {
  ContentEditorialVisibilityMethods,
  ContentEditorialVisibilityOptions,
  ContentVisibilityChange,
  ContentVisibilityMembers,
} from "./visibility";

import {
  cancelCascadedContentSubmissions,
  findCascadedContentSubmissions,
} from "../approvals/server/cascade";
import { cancelContentSubmissions } from "../approvals/server/submissions";
import { ContentContainerAssignmentError } from "../containers/association";
import { resolveContentContainerAssignment } from "../containers/server/assignment";
import {
  ContentEngineError,
  ContentRevisionNotRestorable,
  ContentVersionConflict,
} from "../errors";
import { contentIdKey, requireContentId } from "../ids";
import { deleteContentTags } from "../tags/server/associations";
import { CONTENT_TAGS_KEY } from "../tags/server/store";
import {
  deleteContentActivity,
  isContentThreadRoot,
  recordContentUpdateActivity,
} from "./activity";
import {
  type ContentAdvancedStore,
  prepareCollectionWrite,
} from "./advanced-store";
import { createContentAttributionWithdrawal } from "./attributions";
import {
  collectContentTranslationAudit,
  CONTENT_REVISION_AUDIT_ACTIONS,
  contentAuditLocales,
  recordContentAudit,
  recordCreatedContentBatch,
  resolveContentAuditLabel,
  withContentDuplicateAudit,
  writeContentAuditEntries,
} from "./audit";
import { buildContentCollections } from "./collection-api";
import { takeOverContentHide } from "./content-actions-access";
import {
  applyContentDeliveryWrite,
  contentSlugHistoryFor,
} from "./delivery-writes";
import { runContentDuplicate } from "./duplicate";
import { createContentFileBindingRevocation } from "./file-bindings";
import {
  assertContentFileReferences,
  CONTENT_HELD_FILES,
  ContentFileReferenceError,
  contentSnapshotFileIds,
} from "./files";
import { deleteContentFollows } from "./follows";
import {
  recordContentHistoricalCorrection,
  recordContentHistoricalEffects,
} from "./historical-effects";
import {
  lockContentHistoricalUsers,
  resolveContentHistoricalState,
} from "./historical-state";
import {
  assertContentHistoricalFiles,
  assertContentHistoricalUpdate,
  contentHistoricalChanges,
  findContentHistoricalConflict,
  refreshContentHistoricalSubmission,
} from "./historical-update";
import { insertContentRecord, insertHistoricalRecords } from "./insert-record";
import { contentLocaleRouting } from "./locale-routing";
import {
  contentNotificationActorId,
  hasContentFirstPublicationRules,
  recordContentFirstPublication,
  recordContentNotificationCleanup,
} from "./notifications/intents";
import { changedPathsToColumns, diffChangedPaths } from "./query";
import { contentRecordShape } from "./record-shape";
import { assertNoContentSelfReference } from "./references";
import {
  contentRevisionSnapshot,
  projectRevisionSnapshot,
} from "./revision-snapshot";
import {
  captureInitialRevisions,
  createContentRevisionsModel,
} from "./revisions-model";
import { createContentSchedulesModel } from "./schedules-model";
import {
  assertContentThreadPlacement,
  ContentThreadPlacementError,
} from "./thread";
import { deleteContentViews } from "./views";
import {
  isContentBaseRowPublic,
  isInVisibilityState,
  visibilityChange,
  visibilityValues,
} from "./visibility";

export interface ContentEditorialOutcome<TDefinition> {
  /** `false` when nothing moved: no write, no revision, no event, no tags. */
  changed: boolean;
  /** Canonical paths - see {@link ContentUpdateResult.changedFields}. */
  changedFields: ContentChangedPath<TDefinition>[];

  delivery?: ContentDeliveryOutcome;
  duplicatedFromId?: ContentId;

  movedTranslations?: number;
  operation: ContentRevisionOperation;
  /** The slug the record answered to *before* this mutation, if it has one. */
  previousSlug: null | string;
  /**
   * Whether the record was public on either side of a write that moved it, so
   * a draft's edit expires no cached page. Absent without `publication`.
   */
  publicState?: ContentPublicState;
  /** Set only by `restore`: the revision the values came from. */
  restoredFromRevisionId: null | number;
  /** `null` on a no-op, since no revision was written. */
  revisionId: null | number;
  row: ContentSelect<TDefinition>;
  version: number;
  visibility?: ContentVisibilityChange;
}

export interface ContentEditorialOptions extends ContentHeldFilesOptions {
  actor: ContentActor;
  /** Join an existing transaction instead of opening one. */
  tx?: ContentDatabase;
}

export interface ContentEditorialWriteOptions extends ContentEditorialOptions {
  expectedVersion: number;
}

export interface ContentEditorialPublicationOptions extends ContentEditorialOptions {
  /** Enforced when supplied. Publishing overwrites no field values, so it is
   * optional: requiring it would fail the publish button whenever a colleague
   * had fixed a typo, for no protection against a lost update. */
  expectedVersion?: number;
}

export type ContentEditorialService<TDefinition> =
  ContentEditorialServiceBase<TDefinition> &
    ContentVisibilityMembers<
      TDefinition,
      ContentEditorialVisibilityMethods<TDefinition>
    > &
    (TDefinition extends { duplication: { enabled: true } }
      ? ContentEditorialDuplicationMethods<TDefinition>
      : Partial<
          Record<keyof ContentEditorialDuplicationMethods<TDefinition>, never>
        >);

export interface ContentEditorialServiceBase<TDefinition> {
  create: (
    values: ContentCreateInput<TDefinition>,
    options: ContentEditorialOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition>>;
  /**
   * Creates a record that already existed elsewhere, with the dates and the
   * moderation state it had there. For trusted server code such as an import:
   * no route, form or option of `create` reaches it.
   *
   * It validates `values` like `create` and writes the record once, so nothing
   * replaces the given dates. The revision and the audit entry are dated now
   * and name `actor`. The next ordinary edit sets `updatedAt` again.
   *
   * It only ever creates. Keep your own map of what you imported, and don't
   * call it again for a record you have.
   *
   * With `tx` it commits nothing by itself, so a few records, your map of them
   * and your checkpoint can be one transaction. Keep it that small in a long
   * import. Let an error end the whole transaction: a refused address
   * (`ContentDeliverySlugReserved`) is noticed after the row was inserted. To
   * go on without the record, call this inside `tx.transaction()`.
   *
   * Nobody is told: no event, notification, email, follow or translation, now
   * or later. The members it mentions are stored as already mentioned. Later
   * writes behave as always, and publishing a draft for the first time
   * announces it. Store `maintenance` in the same transaction as the record,
   * and do that work after the commit. Attribute a guest's record and confirm
   * its attachments in that transaction too, because readers can see it as
   * soon as it commits.
   *
   * For a content type with `tags`, `values.tags` holds tag ids in display order,
   * at most as many as `contentTagLimitOf` answers.
   *
   * @throws {ContentHistoricalStateError} When `state` can't be stored. Thrown
   * before anything is written; branch on `code`.
   * @throws {ZodError} When `values` does not satisfy `schemas.create`.
   *
   * @example
   * ```ts
   * const { maintenance, row } = await topics.createHistorical(
   *   { body, forum, title },
   *   {
   *     actor: CONTENT_SYSTEM_ACTOR,
   *     state: {
   *       closed: { at: new Date("2015-03-02T08:00:00Z"), by: null },
   *       createdAt: new Date("2014-06-01T12:30:00Z"),
   *       publishedAt: new Date("2014-06-01T12:30:00Z"),
   *     },
   *     tx,
   *   },
   * );
   * await savePending(tx, { maintenance, topicId: row.id });
   * ```
   */
  createHistorical: (
    values: ContentCreateInput<TDefinition> & ContentTagValues<TDefinition>,
    options: ContentHistoricalCreateOptions,
  ) => Promise<ContentHistoricalOutcome<TDefinition>>;
  /**
   * Create up to 500 records of this type in one transaction. Each input has
   * the values and state of {@link createHistorical}. Results follow input
   * order. Store every mapping and maintenance record before committing.
   * Roll back the entire batch on any error. Server-only.
   *
   * @example
   * ```ts
   * const imported = await replies.createHistoricalBatch(rows, { actor, tx });
   * ```
   */
  createHistoricalBatch: (
    entries: readonly {
      state: ContentHistoricalCreateOptions["state"];
      values: ContentCreateInput<TDefinition> & ContentTagValues<TDefinition>;
    }[],
    options: Pick<ContentHistoricalCreateOptions, "actor" | "tx">,
  ) => Promise<ContentHistoricalOutcome<TDefinition>[]>;

  delete: (
    id: ContentIdOf<TDefinition>,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  publish: (
    id: ContentIdOf<TDefinition>,
    options: ContentEditorialPublicationOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;

  relations: {
    [
      K in ContentRelationCollectionName<TDefinition>
    ]: ContentEditorialRelationMethods<
      TDefinition,
      ContentReferenceIdOf<ContentFieldsOf<TDefinition>[K]>
    >;
  };
  /** The editorial repeatable operations, each carrying its own child shape. */
  repeatable: {
    [
      K in ContentRepeatableFieldName<TDefinition>
    ]: ContentEditorialRepeatableMethods<TDefinition, K>;
  };
  restore: (
    id: ContentIdOf<TDefinition>,
    revisionId: number,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  /** Revision reads. Writes go through the mutations above. */
  revisions: ContentRevisionsModel;

  schedules: ContentSchedulesModel | undefined;
  unpublish: (
    id: ContentIdOf<TDefinition>,
    options: ContentEditorialPublicationOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  update: (
    id: ContentIdOf<TDefinition>,
    values: ContentUpdateInput<TDefinition>,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  /**
   * Corrects a record that `createHistorical` wrote, such as a link to a post
   * that was imported later. For the import that wrote it, and nothing else:
   * it leaves no "edited" mark, so it works only in `withServerContext`, in
   * your transaction, and only while the newest revision is the import's own.
   * Any later edit, hide, move or restore ends that for good, and answers
   * `conflict`.
   *
   * It sets text, rich text and plain values, validated like in `update`. The
   * author, the container, relations, the address, tags and file fields are
   * refused. Every date stays, and so do a hide, a close and who wrote it. The
   * correction is a new version with a revision and an audit entry, dated now
   * and marked `historical`. Values the record already has write nothing.
   *
   * Nobody is told, now or later. New mentions count as already notified, and
   * those that are gone are forgotten. The next ordinary edit behaves as
   * always.
   *
   * Confirmations of files that are still in the text stay in force. One whose
   * file is gone ends in the same transaction. Confirm newly named private
   * files with `bindContentAttachment` afterwards, and throw when that answers
   * `conflict`, so the text goes away with it.
   *
   * Store the returned `revisionId` in your map, and `maintenance` like that of
   * `createHistorical`, in the same transaction.
   *
   * @throws {ContentHistoricalUpdateError} Before anything is written; branch
   * on `code`.
   * @throws {ZodError} When `values` does not satisfy `schemas.update`.
   *
   * @example
   * ```ts
   * const result = await topics.updateHistorical(
   *   topicId,
   *   { body: withResolvedLinks },
   *   { actor: CONTENT_SYSTEM_ACTOR, expectedRevisionId: mapped.revisionId, tx },
   * );
   * if (result.status === "conflict") return report(result.reason);
   * if (result.status === "applied") {
   *   await saveCorrected(tx, topicId, result);
   * }
   * ```
   */
  updateHistorical: (
    id: ContentIdOf<TDefinition>,
    values: ContentUpdateInput<TDefinition>,
    options: ContentHistoricalUpdateOptions,
  ) => Promise<ContentHistoricalUpdateResult>;
}

export interface ContentEditorialRelationMethods<
  TDefinition,
  TRelatedId = ContentId,
> {
  add: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemId: TRelatedId,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  /** The current targets, in stored order. Reads take no version. */
  get: (
    itemId: ContentIdOf<TDefinition>,
    options?: ContentEditorialOptions,
  ) => Promise<TRelatedId[]>;
  remove: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemId: TRelatedId,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  reorder: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemIds: readonly TRelatedId[],
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  set: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemIds: readonly TRelatedId[],
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
}

/** The editorial repeatable operations, typed from the field's own leaves. */
export interface ContentEditorialRepeatableMethods<TDefinition, TName> {
  create: (
    itemId: ContentIdOf<TDefinition>,
    values: ContentValuesOf<ContentInnerFieldsOf<TDefinition, TName>>,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  delete: (
    itemId: ContentIdOf<TDefinition>,
    childId: number,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  list: (
    itemId: ContentIdOf<TDefinition>,
    options?: ContentEditorialOptions,
  ) => Promise<
    ContentRepeatableRow<ContentInnerFieldsOf<TDefinition, TName>>[]
  >;
  reorder: (
    itemId: ContentIdOf<TDefinition>,
    childIds: readonly number[],
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  set: (
    itemId: ContentIdOf<TDefinition>,
    rows: readonly ContentRepeatableInputRow<
      ContentInnerFieldsOf<TDefinition, TName>
    >[],
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
  update: (
    itemId: ContentIdOf<TDefinition>,
    childId: number,
    values: Partial<ContentValuesOf<ContentInnerFieldsOf<TDefinition, TName>>>,
    options: ContentEditorialWriteOptions,
  ) => Promise<ContentEditorialOutcome<TDefinition> | null>;
}

/**
 * Builds the editorial (versioned) write service. Plugins use the model's `editorialService` factory instead,
 * which passes the right tables and columns.
 */
export const createContentEditorialService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  advanced,
  c,
  cascadeTranslations,
  columns,
  definition,
  pluginId,
  provenance,
  schemas,
  table,
  translations,
}: {
  /** The collection store, or nothing for a content type that declares none. */
  advanced?: ContentAdvancedStore;
  c: Context;

  cascadeTranslations?:
    | ((options: {
        actor: ContentActor;
        itemId: ContentId;
        operation: "publish" | "unpublish";
        tx: ContentDatabase;
      }) => Promise<number>)
    | null;
  columns: Record<string, PgColumn>;
  definition: TDefinition;
  pluginId: string;
  /** Needed by a content type with `historicalAttribution` or `attachmentBindings`. */
  provenance?: ContentProvenanceTables;
  schemas: ContentSchemas<TDefinition>;
  table: PgTableWithColumns<TableConfig>;
  translations?: {
    columns: Record<string, PgColumn>;
    editorial: () => ContentTranslationEditorialService<TDefinition>;
    model: () => ContentTranslationModel<TDefinition>;
    table: PgTable;
  };
}): ContentEditorialService<TDefinition> => {
  if (!definition.editorial.enabled) {
    throw new ContentEngineError(
      "The editorial service needs `editorial: true` on the content type.",
      { contentTypeId: definition.id },
    );
  }

  const contentTypeId = definition.id;
  const store = advanced;
  const withdrawAttributions = createContentAttributionWithdrawal(
    definition,
    provenance?.attributions,
  );
  const revokeFileBindings = createContentFileBindingRevocation(
    definition,
    provenance?.fileBindings,
  );
  const {
    fields,
    collectionFields,
    galleryFieldNames,
    idPrefixedSlug,
    ownSelection,
    projectRow,
    readOne,
    withCreateSlugs,
    withUpdateSlugs,
  } = contentRecordShape(definition, columns, table);
  // Every canonical path a create "changes", which is all of them: a scalar by
  // its own name, a group by each of its leaves, a collection whole.
  const allPaths = [
    ...Object.entries(fields).flatMap(([name, fieldValue]) =>
      fieldValue.kind === "group"
        ? Object.keys(
            (fieldValue as { fields: Record<string, unknown> }).fields,
          ).map(leaf => `${name}.${leaf}`)
        : [name],
    ),
    ...Object.keys(collectionFields),
  ] as ContentChangedPath<TDefinition>[];
  const primaryCursor = columns.id;
  const versionColumn = columns.version;
  const publication = definition.publication.enabled;
  const slugField = definition.publicApi.enabled
    ? definition.publicApi.slugField
    : null;

  const revisions = createContentRevisionsModel({ c, definition, pluginId });
  const schedules = definition.editorial.scheduling.enabled
    ? createContentSchedulesModel({ c, definition, pluginId })
    : undefined;

  // Only a shared slug is this service's business: a localized one is a column
  // on the translation table, and `translation-editorial-service` owns its
  // history.
  const deliveryEnabled =
    definition.delivery.enabled && definition.delivery.slugScope === "shared";
  const slugHistory = contentSlugHistoryFor({ c, definition, pluginId });

  const publiclyVisible = (row: null | Record<string, unknown>): boolean => {
    if (row === null || !publication) return false;

    return isContentBaseRowPublic(row);
  };

  /** Spread into a changed outcome; see {@link ContentEditorialOutcome.publicState}. */
  const publicStateOf = (
    before: null | Record<string, unknown>,
    after: null | Record<string, unknown>,
  ): { publicState?: ContentPublicState } =>
    publication
      ? {
          publicState: {
            isPublic: publiclyVisible(after),
            wasPublic: publiclyVisible(before),
          },
        }
      : {};

  /**
   * The row as it stood before a publish or an unpublish. Reconstructed, not
   * re-read: the transition is guarded on the state it changes, and a second
   * `SELECT` would race with the writer that just won.
   */
  const invert = (
    operation: "publish" | "unpublish",
    row: Record<string, unknown>,
  ): Record<string, unknown> => ({
    ...row,
    status: operation === "publish" ? "draft" : "published",
  });

  /**
   * The delivery half of one mutation, inside its transaction. `before` and
   * `after` are the rows the caller holds on each side of its guarded write,
   * never a re-read. `undefined` for a content type without delivery.
   */
  const applyDelivery = async (
    tx: ContentDatabase,
    {
      after,
      before,
      itemId,
    }: {
      after: null | Record<string, unknown>;
      before: null | Record<string, unknown>;
      itemId: ContentId;
    },
  ): Promise<ContentDeliveryOutcome | undefined> => {
    if (!deliveryEnabled) return undefined;

    return await applyContentDeliveryWrite({
      definition,
      routing: contentLocaleRouting(c),
      slugHistory,
      transition: {
        isPublic: publiclyVisible(after),
        itemId,
        // A shared slug belongs to no single language: one reservation covers every
        // locale the record appears in, because they all answer to the same segment.
        languageId: null,
        locale: null,
        previousSlug: slugOf(before),
        slug: slugOf(after),
        wasPublic: publiclyVisible(before),
      },
      tx,
    });
  };
  const toRow = (row: Record<string, unknown>): ContentSelect<TDefinition> =>
    projectRow(row) as ContentSelect<TDefinition>;

  const versionOf = (row: Record<string, unknown>): number =>
    typeof row.version === "number" ? row.version : 1;

  const slugOf = (row: null | Record<string, unknown>): null | string => {
    if (!row || slugField === null) return null;
    const value = row[slugField];

    return typeof value === "string" ? value : null;
  };

  /** Runs `body` in the caller's transaction, or in one opened for it. */
  const transact = async <TResult>(
    options: ContentEditorialOptions,
    body: (tx: ContentDatabase) => Promise<TResult>,
  ): Promise<TResult> => {
    if (options.tx) return await body(options.tx);

    return await c.get("db").transaction(async tx => await body(tx));
  };

  /**
   * The record's title for its audit entry. A localized title lives on the
   * default translation, read in this transaction - before a delete, since the
   * translations go with the row.
   */
  const auditLabel = async (
    tx: ContentDatabase,
    itemId: ContentId,
    row: null | Record<string, unknown>,
  ): Promise<null | string> =>
    await resolveContentAuditLabel(
      definition,
      row,
      translations && definition.localization.enabled
        ? async () =>
            await translations
              .model()
              .findByLocale(
                itemId as ContentIdOf<TDefinition>,
                definition.localization.defaultLocale,
                { tx },
              )
        : undefined,
    );

  const capture = async (
    tx: ContentDatabase,
    {
      actor,
      auditLabel: knownLabel,
      auditMetadata,
      changedFields,
      historical = false,
      operation,
      restoredFromRevisionId,
      row,
      version,
    }: {
      actor: ContentActor;
      /** Read before a delete, while the translations still exist. */
      auditLabel?: null | string;
      auditMetadata?: Record<string, unknown>;
      changedFields: readonly string[];
      /** Written by an import. See {@link ContentRevisionSnapshot.historical}. */
      historical?: boolean;
      operation: ContentRevisionOperation;
      restoredFromRevisionId?: number;
      row: Record<string, unknown>;
      version: number;
    },
  ): Promise<number> => {
    const itemId = requireContentId(
      definition.idStrategy,
      row.id,
      contentTypeId,
    );
    // Read after the write and inside the transaction, so the snapshot is the
    // post-mutation state. A delete passes the collections it read beforehand,
    // as the rows are already gone.
    const collections =
      operation === "delete"
        ? ((row.__collections as Record<string, unknown> | undefined) ?? {})
        : ((await store?.load(itemId, tx)) ?? {});

    const snapshot: ContentRevisionSnapshot = {
      ...contentRevisionSnapshot(definition, {
        ...row,
        ...collections,
        version,
      }),
      ...(historical ? { historical } : {}),
    };

    const revisionId = await revisions.capture(tx, {
      actor,
      changedFields,
      // Pinned with the revision: a file named by a retained snapshot has to
      // stay undeletable, or a restore brings back a broken image.
      fileIds: contentSnapshotFileIds(definition, snapshot),
      itemId,
      operation,
      restoredFromRevisionId,
      // The version the record now holds; for a delete see `remove` below.
      snapshot,
      version,
    });

    // In the revision's transaction, so the entry exists exactly when the write
    // does. It points at the revision, which already holds the values.
    await recordContentAudit(c, tx, {
      action: CONTENT_REVISION_AUDIT_ACTIONS[operation],
      actor,
      changedFields,
      definition,
      itemId,
      label: knownLabel ?? (await auditLabel(tx, itemId, row)),
      metadata: {
        version,
        ...(restoredFromRevisionId === undefined
          ? {}
          : { restoredFromRevisionId }),
        ...auditMetadata,
      },
      pluginId,
      revisionId,
    });

    return revisionId;
  };

  /**
   * After a guarded write matched nothing: `null` for a record that is gone
   * (404), a conflict for one that moved (409).
   */
  const goneOrConflict = async (
    tx: ContentDatabase,
    id: ContentId,
    expectedVersion: number,
  ): Promise<null> => {
    const [current] = await tx
      .select({ version: versionColumn })
      .from(table)
      .where(eq(primaryCursor, id))
      .limit(1);
    if (!current) return null;

    throw new ContentVersionConflict({
      contentTypeId,
      currentVersion: versionOf(current),
      expectedVersion,
      itemId: id,
    });
  };

  /**
   * The conditional write every editorial mutation goes through. `WHERE id =
   * $id AND version = $expected` is the whole locking mechanism, with no
   * read-then-write window.
   */
  const guardedWrite = async (
    tx: ContentDatabase,
    id: ContentId,
    expectedVersion: number,
    values: Record<string, unknown>,
  ): Promise<null | Record<string, unknown>> => {
    const [row] = await tx
      .update(table)
      .set({ ...values, version: sql`${versionColumn} + 1` })
      .where(and(eq(primaryCursor, id), eq(versionColumn, expectedVersion)))
      .returning(ownSelection());

    return row ?? (await goneOrConflict(tx, id, expectedVersion));
  };

  /**
   * Moves every language of one record with the record itself.
   *
   * Each goes through the translation editorial layer, in this transaction,
   * rather than one bulk `UPDATE`: a published language needs its delivery
   * address reserved, or it resolves nowhere, and its history should say when
   * it went out. Those transitions are guarded on state, so a language already
   * in the requested one is untouched.
   */
  const cascade = async (
    tx: ContentDatabase,
    itemId: ContentId,
    operation: "publish" | "unpublish",
    actor: ContentActor,
  ): Promise<number> => {
    if (!cascadeTranslations) return 0;
    if (!definition.publication.enabled) return 0;

    return await cascadeTranslations({ actor, itemId, operation, tx });
  };

  const unchanged = (
    operation: ContentRevisionOperation,
    current: Record<string, unknown>,
  ): ContentEditorialOutcome<TDefinition> => ({
    changed: false,
    changedFields: [],
    operation,
    previousSlug: slugOf(current),
    restoredFromRevisionId: null,
    revisionId: null,
    row: toRow(current),
    version: versionOf(current),
  });

  /**
   * Publish and unpublish, which guard on the state rather than the version, so
   * a retried queue task is harmless. A supplied `expectedVersion` is `AND`ed
   * on top. A localized record moves its translations with it - see
   * `cascadeTranslations`.
   */
  const transition = async (
    id: ContentId,
    options: ContentEditorialPublicationOptions,
    operation: "publish" | "unpublish",
    values: Record<string, unknown>,
    guard: SQL,
  ): Promise<ContentEditorialOutcome<TDefinition> | null> =>
    await transact(options, async tx => {
      const conditions = [eq(primaryCursor, id), guard];
      if (options.expectedVersion !== undefined) {
        conditions.push(eq(versionColumn, options.expectedVersion));
      }

      // `publishedAt` is never rewritten, so NULL under the row lock means the
      // first publication - read only when a notification rule wants to know.
      const [unpublished] =
        operation === "publish" &&
        hasContentFirstPublicationRules(c, definition)
          ? await tx
              .select({ publishedAt: columns.publishedAt })
              .from(table)
              .where(eq(primaryCursor, id))
              .limit(1)
              .for("update")
          : [];

      const [row] = await tx
        .update(table)
        .set({ ...values, version: sql`${versionColumn} + 1` })
        .where(and(...conditions))
        .returning(ownSelection());

      // Each language the record moves with it is part of this one operation,
      // so its audit entry is held back and folded into the record's own.
      const cascadeAudited = async () =>
        await collectContentTranslationAudit(
          c,
          definition,
          async () => await cascade(tx, id, operation, options.actor),
        );

      if (!row) {
        const current = await readOne(id, tx);
        if (!current) return null;

        // Nothing matched but the record exists: either it was already in the
        // requested state, or the version moved. Only the second is an error.
        if (
          options.expectedVersion !== undefined &&
          versionOf(current) !== options.expectedVersion
        ) {
          throw new ContentVersionConflict({
            contentTypeId,
            currentVersion: versionOf(current),
            expectedVersion: options.expectedVersion,
            itemId: id,
          });
        }

        // The base row was already there, but its languages may not be: a
        // record can be published with draft translations, and nothing else
        // would reconcile them. Each language's own guard keeps it a no-op once
        // it is published.
        const { entries, result: moved } = await cascadeAudited();
        // The record did not move, so there is no entry to fold into: each
        // language that did move is its own operation after all.
        await writeContentAuditEntries(c, tx, entries);

        return {
          ...unchanged(operation, current),
          // `changed` describes the base row; the languages that moved are
          // reported separately, because they still matter to search and the
          // sitemap.
          ...(moved === 0 ? {} : { movedTranslations: moved }),
        };
      }

      if (unpublished?.publishedAt === null) {
        await recordContentFirstPublication(c, tx, {
          actorId: contentNotificationActorId(c, options.actor),
          definition,
          itemId: id,
        });
      }

      // After the base row moves and before this record's own revision, so each
      // language's delivery reservation is taken against a record that is already
      // publicly visible: a localized address is only public when both halves are.
      const { entries, result: moved } = await cascadeAudited();
      const locales = contentAuditLocales(entries);

      const version = versionOf(row);
      const revisionId = await capture(tx, {
        actor: options.actor,
        ...(locales.length > 0 ? { auditMetadata: { locales } } : {}),
        changedFields: [],
        operation,
        row,
        version,
      });

      // A publish reserves the current slug; an unpublish leaves the history,
      // so the old URLs redirect again when the record comes back.
      const before = invert(operation, row);
      const delivery = await applyDelivery(tx, {
        after: row,
        before,
        itemId: id,
      });

      return {
        changed: true,
        changedFields: [],
        ...(delivery === undefined ? {} : { delivery }),
        ...(moved === 0 ? {} : { movedTranslations: moved }),
        operation,
        ...publicStateOf(before, row),
        previousSlug: slugOf(row),
        restoredFromRevisionId: null,
        revisionId,
        row: toRow(row),
        version,
      };
    });

  const visibilityTransition = async (
    id: ContentId,
    options: ContentEditorialVisibilityOptions,
    action: ContentVisibilityAction,
  ): Promise<ContentEditorialOutcome<TDefinition> | null> =>
    await transact(options, async tx => {
      const [current] = await tx
        .select(ownSelection())
        .from(table)
        .where(eq(primaryCursor, id))
        .limit(1)
        .for("update");
      if (!current) return null;

      if (
        options.expectedVersion !== undefined &&
        versionOf(current) !== options.expectedVersion
      ) {
        throw new ContentVersionConflict({
          contentTypeId,
          currentVersion: versionOf(current),
          expectedVersion: options.expectedVersion,
          itemId: id,
        });
      }

      if (isInVisibilityState(action, current)) {
        const row =
          action === "hide"
            ? await takeOverContentHide(
                tx,
                { columns, definition, table },
                current,
                options.actor.userId,
              )
            : current;

        return {
          ...unchanged(action, current),
          row: toRow(row),
          visibility: visibilityChange({
            actorUserId: options.actor.userId,
            after: row,
            before: current,
          }),
        };
      }

      const row = await guardedWrite(
        tx,
        id,
        versionOf(current),
        visibilityValues(action, options.actor.userId),
      );
      if (!row) return null;

      const version = versionOf(row);
      const revisionId = await capture(tx, {
        actor: options.actor,
        changedFields: [],
        operation: action,
        row,
        version,
      });

      // One transaction: its connection runs one statement at a time.
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const delivery = await applyDelivery(tx, {
        after: row,
        before: current,
        itemId: id,
      });

      return {
        changed: true,
        changedFields: [],
        ...(delivery === undefined ? {} : { delivery }),
        operation: action,
        ...publicStateOf(current, row),
        previousSlug: slugOf(current),
        restoredFromRevisionId: null,
        revisionId,
        row: toRow(row),
        version,
        visibility: visibilityChange({
          actorUserId: options.actor.userId,
          after: row,
          before: current,
        }),
      };
    });

  const hideableMethods: ContentEditorialVisibilityMethods<TDefinition> = {
    hide: async (id, options) =>
      await visibilityTransition(id, options, "hide"),
    unhide: async (id, options) =>
      await visibilityTransition(id, options, "unhide"),
  };

  /**
   * Every editorial collection mutation needs an actor and an expected version.
   * Checked, not defaulted: a defaulted version would silently overwrite
   * whatever it finds.
   */
  const assertWriteOptions = (
    field: string,
    options: Partial<ContentEditorialWriteOptions> | undefined,
  ): ContentEditorialWriteOptions => {
    if (options?.actor && typeof options.expectedVersion === "number") {
      return options as ContentEditorialWriteOptions;
    }

    throw new ContentEngineError(
      `An editorial mutation of "${field}" needs \`{ actor, expectedVersion }\`. Use \`model.service(c).${field}\` for a write with no version guard.`,
      { contentTypeId },
    );
  };

  /**
   * `locked` is the record a caller already read and locked in this
   * transaction. `correction` is an argument of its own, so nothing in
   * `update`'s options can ask for it: it runs right before the write, and a
   * `false` leaves everything as it is.
   */
  const updateRecord = async (
    id: ContentIdOf<TDefinition>,
    values: ContentUpdateInput<TDefinition>,
    options: ContentEditorialWriteOptions,
    locked?: Record<string, unknown>,
    correction?: {
      allow: (patch: Record<string, unknown>) => Promise<boolean>;
    },
  ): Promise<ContentEditorialOutcome<TDefinition> | null> =>
    await transact(options, async tx => {
      // Parsed before the row is read, so an invalid payload costs no query,
      // and slugs normalised before the diff, so a different case is no change.
      const patch = withUpdateSlugs(schemas.update.parse(values), { id });

      // Locked before the collections are read, so a collection mutation
      // derives its next state from the committed one. The version guard below
      // still decides the winner; the lock makes the loser wait to be told it
      // lost. Without collections the guarded `UPDATE` alone serialises the
      // write.
      const current =
        locked ??
        (await readOne(id, tx, {
          forUpdate: store?.enabled === true,
        }));
      if (!current) return null;

      const changedPaths = diffChangedPaths(fields, current, patch);
      // Before the guarded write, so a reorder to the stored order is a no-op
      // exactly like re-sending an unchanged title.
      const collections = await prepareCollectionWrite(store, tx, id, patch);
      const changedFields = [
        ...changedPaths,
        ...collections.fields,
      ] as ContentChangedPath<TDefinition>[];

      // A no-op succeeds without bumping the version or leaving a revision. A
      // stale `expectedVersion` is deliberately not checked: there is nothing
      // to overwrite.
      if (changedFields.length === 0) return unchanged("update", current);
      if (correction && !(await correction.allow(patch))) return null;

      await assertContentFileReferences(c, definition, patch, tx, {
        existing: async () => ({
          ...projectRow(current),
          ...(await store?.load(id, tx, galleryFieldNames)),
        }),
        itemId: id,
      });
      assertNoContentSelfReference(definition, id, patch);
      await assertContentThreadPlacement(
        tx,
        { columns, definition, table },
        {
          id,
          values: patch,
        },
      );
      await resolveContentContainerAssignment(tx, definition, patch, current);

      // The version guard runs first, before a junction or child row is
      // touched: a writer with a stale `expectedVersion` fails here and leaves
      // the collections as it found them.
      const row = await guardedWrite(tx, id, options.expectedVersion, {
        ...(changedPaths.length > 0
          ? changedPathsToColumns(fields, patch, changedPaths)
          : {}),
        // Its own value, or the column's `$onUpdate` would set today.
        ...(correction ? { updatedAt: sql`${columns.updatedAt}` } : {}),
      });
      if (!row) return null;
      await withdrawAttributions(tx, id, { changed: changedPaths, row });
      await revokeFileBindings(tx, id, { changed: changedPaths, row });

      // What the timeline under a thread's root shows: read before the write.
      const tagsBefore =
        collections.fields.includes(CONTENT_TAGS_KEY) &&
        isContentThreadRoot(c, definition.id)
          ? (await store?.load(id, tx, [CONTENT_TAGS_KEY]))?.[CONTENT_TAGS_KEY]
          : undefined;
      if (collections.fields.length) await collections.apply();

      const version = versionOf(row);
      const revisionId = await capture(tx, {
        actor: options.actor,
        ...(correction ? { auditMetadata: { historical: true } } : {}),
        changedFields,
        historical: correction !== undefined,
        operation: "update",
        row,
        version,
      });

      // The timeline would say that the title changed today.
      if (!correction) {
        await recordContentUpdateActivity(c, tx, definition, {
          after: row,
          before: current,
          changedFields,
          itemId: id,
          ...(tagsBefore === undefined
            ? {}
            : { tagsAfter: patch[CONTENT_TAGS_KEY], tagsBefore }),
        });
      }

      // After the guarded write, so only the writer that won the version race
      // takes the reservation.
      const delivery = await applyDelivery(tx, {
        after: row,
        before: current,
        itemId: id,
      });

      return {
        changed: true,
        changedFields,
        ...(delivery === undefined ? {} : { delivery }),
        operation: "update" as const,
        ...publicStateOf(current, row),
        previousSlug: slugOf(current),
        restoredFromRevisionId: null,
        revisionId,
        row: toRow(row),
        version,
      };
    });

  const runCollection = async (
    itemId: ContentId,
    field: string,
    compute: (current: unknown[]) => unknown[],
    options: Partial<ContentEditorialWriteOptions> | undefined,
  ): Promise<ContentEditorialOutcome<TDefinition> | null> => {
    const write = assertWriteOptions(field, options);

    return await transact(write, async tx => {
      const locked = await readOne(itemId, tx, { forUpdate: true });
      if (!locked) return null;

      const current = await store?.load(itemId, tx, [field]);
      const value = current?.[field];
      const next = compute(Array.isArray(value) ? value : []);

      return await updateRecord(
        itemId as ContentIdOf<TDefinition>,
        { [field]: next } as ContentUpdateInput<TDefinition>,
        { ...write, tx },
        locked,
      );
    });
  };

  const collectionApi = {
    read: async (itemId: ContentId, field: string, options: unknown) => {
      const loaded = await store?.load(
        itemId,
        (options as ContentEditorialOptions | undefined)?.tx ?? c.get("db"),
        [field],
      );
      const value = loaded?.[field];

      return Array.isArray(value) ? value : [];
    },
    run: runCollection,
    write: async (
      itemId: ContentId,
      field: string,
      next: readonly unknown[],
      options: Partial<ContentEditorialWriteOptions> | undefined,
    ) => {
      // `set` replaces the collection whole, so it reads nothing and needs no
      // lock of its own; the guarded `UPDATE` inside `update` serialises it.
      const write = assertWriteOptions(field, options);

      return await editorial.update(
        itemId as ContentIdOf<TDefinition>,
        { [field]: [...next] } as ContentUpdateInput<TDefinition>,
        write,
      );
    },
  };

  const { relations: mutableRelations, repeatable: mutableRepeatables } =
    buildContentCollections(definition, store?.fields ?? [], collectionApi);

  const recordOptions = {
    columns,
    definition,
    fields,
    idPrefixedSlug,
    ownSelection,
    store,
    table,
    withCreateSlugs,
  };

  // `historical` is an argument of its own, so nothing in `create`'s options
  // can ask for it.
  const createRecord = async (
    values: ContentCreateInput<TDefinition>,
    options: ContentEditorialOptions,
    historical?: ResolvedContentHistoricalState,
  ): Promise<ContentEditorialOutcome<TDefinition>> =>
    await transact(options, async tx => {
      const parsed = schemas.create.parse(values) as Record<string, unknown>;
      if (historical) {
        await lockContentHistoricalUsers(tx, definition, historical);
      }

      const { itemId, row } = await insertContentRecord(
        c,
        tx,
        { ...recordOptions, systemValues: historical?.columns },
        parsed,
        options[CONTENT_HELD_FILES],
      );

      const version = versionOf(row);
      const revisionId = await capture(tx, {
        actor: options.actor,
        auditMetadata: historical?.auditMetadata,
        historical: historical !== undefined,
        // Everything is new, so every path "changed".
        changedFields: allPaths,
        operation: "create",
        row,
        version,
      });

      // A draft reserves nothing, but a taken address is better reported now
      // than at publish time. A historical record that is public reserves it.
      // One transaction: its connection runs one statement at a time.
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const delivery = await applyDelivery(tx, {
        after: row,
        before: null,
        itemId,
      });

      return {
        changed: true,
        changedFields: allPaths,
        ...(delivery === undefined ? {} : { delivery }),
        operation: "create",
        ...publicStateOf(null, row),
        previousSlug: null,
        restoredFromRevisionId: null,
        revisionId,
        row: toRow(row),
        version,
      };
    });

  const correctRecord = async (
    id: ContentIdOf<TDefinition>,
    values: ContentUpdateInput<TDefinition>,
    { actor, expectedRevisionId, tx }: ContentHistoricalUpdateOptions,
  ): Promise<ContentHistoricalUpdateResult> => {
    const registered = assertContentHistoricalUpdate(c, tx, definition, values);
    const parsed = schemas.update.parse(values) as Record<string, unknown>;

    const locked = await readOne(id, tx, { forUpdate: true });
    // A deleted reply with answers keeps its row, and its text.
    if (!locked || locked.deletedAt instanceof Date) {
      return { current: null, reason: "record_gone", status: "conflict" };
    }
    const latest = await revisions.latest(id, tx);
    const current = latest && {
      revisionId: latest.id,
      version: latest.version,
    };
    const changes = new Set(
      contentHistoricalChanges(definition, { current: locked, values: parsed }),
    );
    if (changes.size === 0) return { current, status: "unchanged" };

    const reason = await findContentHistoricalConflict(tx, {
      current,
      definition,
      expectedRevisionId,
      itemId: id,
      revisions,
      version: versionOf(locked),
    });

    const outcome = await updateRecord(
      id,
      Object.fromEntries(
        Object.entries(values).filter(([name]) => changes.has(name)),
      ) as ContentUpdateInput<TDefinition>,
      { actor, expectedVersion: versionOf(locked), tx },
      locked,
      {
        // Asked once something would change, so a repeated call answers
        // `unchanged` whoever wrote the newest revision.
        allow: async patch => {
          if (reason !== null) return false;
          await assertContentHistoricalFiles(tx, definition, {
            current: locked,
            patch,
          });

          return true;
        },
      },
    );
    if (!outcome) {
      return reason === null
        ? { current: null, reason: "record_gone", status: "conflict" }
        : { current, reason, status: "conflict" };
    }
    if (outcome.revisionId === null) return { current, status: "unchanged" };

    const row = outcome.row as Record<string, unknown>;
    await refreshContentHistoricalSubmission(c, tx, registered, id, row);

    return {
      maintenance: await recordContentHistoricalCorrection(c, tx, {
        changedFields: outcome.changedFields,
        definition,
        itemId: id,
        pluginId: registered.pluginId,
        row,
      }),
      revisionId: outcome.revisionId,
      status: "applied",
      version: outcome.version,
    };
  };

  const editorial: ContentEditorialServiceBase<TDefinition> = {
    create: async (values, options) => await createRecord(values, options),

    createHistorical: async (values, { actor, state, tx }) => {
      const historical = resolveContentHistoricalState(c, definition, state);

      return await transact({ actor, tx }, async database => {
        const { revisionId, row } = await createRecord(
          values,
          { actor, tx: database },
          historical,
        );

        return {
          maintenance: await recordContentHistoricalEffects(c, database, {
            definition,
            historical,
            row,
          }),
          revisionId,
          row,
        };
      });
    },

    createHistoricalBatch: async (entries, { actor, tx }) => {
      if (!Array.isArray(entries) || entries.length > 500) {
        throw new RangeError("Pass up to 500 historical records.");
      }
      if (!entries.length) return [];

      const prepare = ({
        state,
        values,
      }: {
        state: ContentHistoricalCreateOptions["state"];
        values: unknown;
      }) => ({
        historical: resolveContentHistoricalState(c, definition, state),
        parsed: schemas.create.parse(values) as Record<string, unknown>,
      });
      const prepared = Array.from(entries, prepare);

      return await transact({ actor, tx }, async database => {
        await lockContentHistoricalUsers(
          database,
          definition,
          prepared.map(entry => entry.historical),
        );

        const rows = await insertHistoricalRecords(
          c,
          database,
          recordOptions,
          prepared.map(({ historical, parsed }) => ({
            parsed,
            systemValues: historical.columns,
          })),
        );
        const inserted = rows.map(({ itemId, row }, index) => ({
          historical: prepared[index].historical,
          itemId,
          row,
          version: versionOf(row),
        }));
        if (deliveryEnabled) {
          for (const { itemId, row } of inserted) {
            await applyDelivery(database, { after: row, before: null, itemId });
          }
        }

        const collections = await store?.loadMany(
          inserted.map(entry => entry.itemId),
          database,
        );
        const ids = await captureInitialRevisions(
          database,
          contentTypeId,
          pluginId,
          inserted.map(({ itemId, row, version }) => {
            const snapshot: ContentRevisionSnapshot = {
              ...contentRevisionSnapshot(definition, {
                ...row,
                ...collections?.get(itemId),
                version,
              }),
              historical: true,
            };

            return {
              actor,
              changedFields: allPaths,
              fileIds: contentSnapshotFileIds(definition, snapshot),
              itemId,
              operation: "create",
              snapshot,
              version,
            };
          }),
        );

        const audits: ContentAuditWrite[] = [];
        const results: ContentHistoricalOutcome<TDefinition>[] = [];
        for (const [index, entry] of inserted.entries()) {
          const { historical, itemId, row, version } = entry;
          const revisionId = ids[index];
          audits.push({
            action: CONTENT_REVISION_AUDIT_ACTIONS.create,
            actor,
            changedFields: allPaths,
            definition,
            itemId,
            label: await auditLabel(database, itemId, row),
            metadata: { version, ...historical.auditMetadata },
            pluginId,
            revisionId,
          });

          const projected = toRow(row);
          const maintenance = await recordContentHistoricalEffects(
            c,
            database,
            { definition, historical, row: projected },
          );
          results.push({ maintenance, revisionId, row: projected });
        }
        await recordCreatedContentBatch(c, database, audits);

        return results;
      });
    },

    delete: async (id, options) =>
      await transact(options, async tx => {
        // Before the `DELETE`, whose cascade takes the junction and child rows:
        // the last moment the history can record them.
        const collections = (await store?.load(id, tx)) ?? {};
        // Likewise the title: a localized one goes with the translation rows.
        const label = definition.localization.enabled
          ? await auditLabel(tx, id, null)
          : null;

        const cascaded = await findCascadedContentSubmissions(
          c,
          tx,
          { columns, definition, table },
          id,
        );

        // Same guard as `guardedWrite`, in a `DELETE` - the version has to be
        // part of the statement that removes the row, not checked before it.
        const [row] = await tx
          .delete(table)
          .where(
            and(
              eq(primaryCursor, id),
              eq(versionColumn, options.expectedVersion),
            ),
          )
          .returning(ownSelection());

        if (!row) return await goneOrConflict(tx, id, options.expectedVersion);

        // The row is gone, so `version + 1` keeps the history strictly
        // increasing instead of colliding with the revision that last wrote
        // this version.
        const version = versionOf(row) + 1;
        const revisionId = await capture(tx, {
          actor: options.actor,
          auditLabel: label,
          changedFields: [],
          operation: "delete",
          row: { ...row, __collections: collections },
          version,
        });

        // The history is kept: the resolver answers 404 by reading the live
        // record, and an incoming link to a deleted article stays diagnosable.
        // Only the sitemap has lost a line.
        // One transaction: its connection runs one statement at a time.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const delivery = await applyDelivery(tx, {
          after: null,
          before: row,
          itemId: id,
        });
        await cancelContentSubmissions(tx, definition, id);
        await cancelCascadedContentSubmissions(c, tx, cascaded);
        await deleteContentFollows(tx, definition, id);
        await deleteContentViews(tx, definition, id);
        await deleteContentActivity(tx, definition, id);
        if (definition.tags.enabled) {
          await deleteContentTags(tx, definition.id, [contentIdKey(id)]);
        }
        await recordContentNotificationCleanup(c, tx, {
          definition,
          itemId: id,
        });

        return {
          changed: true,
          changedFields: [],
          ...(delivery === undefined ? {} : { delivery }),
          operation: "delete",
          ...publicStateOf(row, null),
          previousSlug: slugOf(row),
          restoredFromRevisionId: null,
          revisionId,
          row: toRow(row),
          version,
        };
      }),

    publish: async (id, options) =>
      await transition(
        id,
        options,
        "publish",
        {
          // COALESCE, so a republish keeps the original date. `publishedAt` is
          // the first-published timestamp and is never rewritten.
          publishedAt: sql`coalesce(${columns.publishedAt}, now())`,
          status: "published",
        },
        ne(columns.status, "published"),
      ),

    restore: async (id, revisionId, options) =>
      await transact(options, async tx => {
        const revision = await revisions.findById(id, revisionId, tx);
        if (!revision) return null;

        const current = await readOne(id, tx, {
          forUpdate: store?.enabled === true,
        });
        if (!current) return null;

        // Declared fields only: a dropped one is ignored, and one added since
        // is absent, so the record keeps what it has.
        const projected = projectRevisionSnapshot(
          definition,
          revision.snapshot,
        );

        const parsed = schemas.update.safeParse(projected);
        if (!parsed.success) {
          throw new ContentRevisionNotRestorable({
            contentTypeId,
            // Field names only: the issue tree names internal paths.
            fields: [
              ...new Set(
                parsed.error.issues
                  .map(issue => String(issue.path[0] ?? ""))
                  .filter(name => name !== ""),
              ),
            ],
            revisionId,
          });
        }

        // Made applicable to the record as it stands before anything is
        // compared: a child whose id is gone becomes a new entry, and a missing
        // relation target stops the restore entirely.
        const prepared = (await store?.prepareRestore(tx, id, parsed.data)) ?? {
          missingRelations: [],
          patch: parsed.data,
        };

        if (prepared.missingRelations.length > 0) {
          throw new ContentRevisionNotRestorable({
            contentTypeId,
            fields: prepared.missingRelations.map(
              entry => `${entry.field} (${entry.ids.join(", ")})`,
            ),
            revisionId,
          });
        }

        const patch = withUpdateSlugs(prepared.patch, { id });
        const changedPaths = diffChangedPaths(fields, current, patch);

        // A restore's file ids come from the past, so a rejection means the
        // field's rules changed since: "this version no longer fits", the 422 a
        // dropped column gets. The revision's pin guarantees the file still
        // exists, not that it satisfies a lowered `maxBytes`.
        try {
          await assertContentFileReferences(c, definition, patch, tx, {
            existing: async () => Promise.resolve(patch),
          });
          // The replies around it may have moved since that revision. Only for a
          // restore that moves the reply: a lowered `maxDepth` must not keep an
          // old text from coming back.
          await assertContentThreadPlacement(
            tx,
            { columns, definition, table },
            {
              id,
              values: Object.fromEntries(
                changedPaths.map(path => [path, patch[path]]),
              ),
            },
          );
          await resolveContentContainerAssignment(
            tx,
            definition,
            patch,
            current,
          );
        } catch (error) {
          if (
            !(error instanceof ContentFileReferenceError) &&
            !(error instanceof ContentThreadPlacementError) &&
            !(error instanceof ContentContainerAssignmentError)
          ) {
            throw error;
          }

          throw new ContentRevisionNotRestorable({
            contentTypeId,
            fields: [error.field],
            revisionId,
          });
        }

        const collections = await prepareCollectionWrite(store, tx, id, patch);
        const changedFields = [
          ...changedPaths,
          ...collections.fields,
        ] as ContentChangedPath<TDefinition>[];

        if (changedFields.length === 0) return unchanged("restore", current);

        const row = await guardedWrite(
          tx,
          id,
          options.expectedVersion,
          changedPaths.length > 0
            ? changedPathsToColumns(fields, patch, changedPaths)
            : {},
        );
        if (!row) return null;
        await withdrawAttributions(tx, id, { changed: changedPaths, row });
        await revokeFileBindings(tx, id, { changed: changedPaths, row });

        if (collections.fields.length) await collections.apply();

        const version = versionOf(row);
        const newRevisionId = await capture(tx, {
          actor: options.actor,
          changedFields,
          operation: "restore",
          restoredFromRevisionId: revisionId,
          row,
          version,
        });

        // Restoring an older slug moves the canonical URL like an edit does.
        // After the guarded write, so a restore that changed no slug writes
        // nothing.
        // One transaction: its connection runs one statement at a time.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const delivery = await applyDelivery(tx, {
          after: row,
          before: current,
          itemId: id,
        });

        return {
          changed: true,
          changedFields,
          ...(delivery === undefined ? {} : { delivery }),
          operation: "restore" as const,
          ...publicStateOf(current, row),
          previousSlug: slugOf(current),
          restoredFromRevisionId: revisionId,
          revisionId: newRevisionId,
          row: toRow(row),
          version,
        };
      }),

    relations:
      mutableRelations as unknown as ContentEditorialServiceBase<TDefinition>["relations"],

    repeatable:
      // Recover the per-field child types after building the dynamic map.
      mutableRepeatables as unknown as ContentEditorialServiceBase<TDefinition>["repeatable"],

    revisions,

    schedules,

    unpublish: async (id, options) =>
      await transition(
        id,
        options,
        "unpublish",
        { status: "draft" },
        eq(columns.status, "published"),
      ),

    update: async (id, values, options) =>
      await updateRecord(id, values, options),

    updateHistorical: async (id, values, options) =>
      await correctRecord(id, values, options),
  };

  const duplication: ContentEditorialDuplicationMethods<TDefinition> = {
    duplicate: async (sourceId, options) => {
      const result = await withContentDuplicateAudit(
        c,
        definition,
        sourceId,
        async () =>
          await runContentDuplicate(
            {
              advanced: store,
              c,
              columns,
              definition,
              pluginId,
              table,
              translation:
                translations as ContentDuplicateDependencies["translation"],
            },
            sourceId,
            options,
            {
              base: async (values, tx, held) =>
                await editorial.create(
                  values as ContentCreateInput<TDefinition>,
                  {
                    actor: options.actor,
                    [CONTENT_HELD_FILES]: held,
                    tx,
                  },
                ),
              idOf: outcome =>
                requireContentId(
                  definition.idStrategy,
                  (outcome.row as { id: unknown }).id,
                  contentTypeId,
                ),
              translation: async (itemId, locale, values, tx, held) => {
                if (!translations) {
                  throw new ContentEngineError(
                    "Duplicating a translation needs the translation editorial service.",
                    { contentTypeId },
                  );
                }

                return await translations
                  .editorial()
                  .create(
                    itemId as ContentIdOf<TDefinition>,
                    locale,
                    values as ContentLocalizedValues<TDefinition>,
                    {
                      actor: options.actor,
                      [CONTENT_HELD_FILES]: held,
                      tx,
                    },
                  );
              },
            },
          ),
      );

      return result
        ? {
            ...result.base,
            duplicatedFromId: sourceId,
            skippedLocales: result.skippedLocales,
            sourceId,
            translations: result.translations,
          }
        : null;
    },
  };

  return {
    ...editorial,
    ...(definition.duplication.enabled ? duplication : {}),
    ...(definition.visibility.enabled ? hideableMethods : {}),
  } as ContentEditorialService<TDefinition>;
};
