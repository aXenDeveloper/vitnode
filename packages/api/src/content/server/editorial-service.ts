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
import type { ContentActor, ContentRevisionOperation } from "../revisions";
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
  ContentUpdateInput,
  ContentValuesOf,
} from "../types";
import type { ContentVisibilityAction } from "../visibility";
import type { ContentAdvancedStore } from "./advanced-store";
import type { ContentDeliveryOutcome } from "./delivery-writes";
import type {
  ContentDuplicateDependencies,
  ContentEditorialDuplicationMethods,
} from "./duplicate";
import type { ContentPublicState } from "./page-cache";
import type { ContentRevisionsModel } from "./revisions-model";
import type { ContentSchedulesModel } from "./schedules-model";
import type { ContentDatabase } from "./service";
import type { ContentTranslationEditorialService } from "./translation-editorial-service";
import type { ContentTranslationModel } from "./translation-model";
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
import {
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_SYSTEM_FIELDS,
  CONTENT_VISIBILITY_FIELDS,
} from "../const";
import { ContentContainerAssignmentError } from "../containers/association";
import { resolveContentContainerAssignment } from "../containers/server/assignment";
import {
  ContentEngineError,
  ContentRevisionNotRestorable,
  ContentVersionConflict,
} from "../errors";
import { contentRelationStrategy, requireContentId } from "../ids";
import { partitionContentFields } from "../localization";
import { contentColumnsToValues, contentStorageColumns } from "../paths";
import {
  collectContentTranslationAudit,
  CONTENT_REVISION_AUDIT_ACTIONS,
  contentAuditLocales,
  recordContentAudit,
  resolveContentAuditLabel,
  withContentDuplicateAudit,
  writeContentAuditEntries,
} from "./audit";
import {
  buildContentRelationOperations,
  buildContentRepeatableOperations,
  contentCollectionKinds,
} from "./collection-api";
import {
  applyContentDeliveryWrite,
  contentSlugHistoryFor,
} from "./delivery-writes";
import { runContentDuplicate } from "./duplicate";
import {
  assertContentFileReferences,
  contentFileCollectionFields,
  ContentFileReferenceError,
  contentSnapshotFileIds,
} from "./files";
import { deleteContentFollows } from "./follows";
import { contentLocaleRouting } from "./locale-routing";
import {
  contentNotificationActorId,
  hasContentFirstPublicationRules,
  recordContentFirstPublication,
  recordContentNotificationCleanup,
} from "./notifications/intents";
import {
  changedPathsToColumns,
  diffChangedPaths,
  toInsertColumns,
} from "./query";
import { assertNoContentSelfReference } from "./references";
import {
  contentRevisionSnapshot,
  projectRevisionSnapshot,
} from "./revision-snapshot";
import { createContentRevisionsModel } from "./revisions-model";
import { createContentSchedulesModel } from "./schedules-model";
import {
  createSlugNormalizer,
  hasIdPrefixedSlug,
  reserveContentId,
} from "./slugs";
import { assertContentThreadPlacement } from "./thread";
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

export interface ContentEditorialOptions {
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
  // Shared fields only, everywhere below. A localized field is a column on the
  // translation table, so selecting it here would address something that does not
  // exist, and diffing it would report every language's value as changed at once.
  // `partitionContentFields` returns every field for a content type without
  // localization, so this is exactly the previous behaviour there.
  const { collectionFields, sharedFields } = partitionContentFields(
    definition.fields,
  );
  const fields = sharedFields;
  const storageColumns = contentStorageColumns(fields);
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

  const generatedColumnNames = [
    ...CONTENT_SYSTEM_FIELDS,
    ...(publication ? CONTENT_PUBLICATION_FIELDS : []),
    ...CONTENT_EDITORIAL_FIELDS,
    ...(definition.visibility.enabled ? CONTENT_VISIBILITY_FIELDS : []),
  ];
  const ownColumnNames = [
    ...generatedColumnNames,
    ...Object.keys(storageColumns),
  ];
  const ownSelection = (): Record<string, PgColumn> =>
    Object.fromEntries(ownColumnNames.map(name => [name, columns[name]]));

  /** A column row in the logical shape - see the plain service's twin. */
  const projectRow = (
    row: Record<string, unknown>,
  ): Record<string, unknown> => {
    const projected: Record<string, unknown> = {};

    for (const name of generatedColumnNames) {
      if (name in row) projected[name] = row[name];
    }

    return { ...projected, ...contentColumnsToValues(fields, row) };
  };

  const revisions = createContentRevisionsModel({ c, definition, pluginId });
  const schedules = definition.editorial.scheduling.enabled
    ? createContentSchedulesModel({ c, definition, pluginId })
    : undefined;

  // Only a **shared** slug is this service's business. A localized slug is a column
  // on the translation table, so a base-row mutation cannot move it and
  // `translation-editorial-service` owns its history - which is also why a localized
  // content type's redirects are per language while a shared slug's are not.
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
   * The row as it stood *before* a publish or an unpublish.
   *
   * Reconstructed rather than re-read, and it is not a guess: a transition is
   * guarded on the state it changes, so a `publish` that returned a row can only
   * have found it unpublished, and an `unpublish` can only have found it published.
   * A second `SELECT` would race with the writer that just won.
   */
  const invert = (
    operation: "publish" | "unpublish",
    row: Record<string, unknown>,
  ): Record<string, unknown> => ({
    ...row,
    publishedAt: row.publishedAt,
    status: operation === "publish" ? "draft" : "published",
  });

  /**
   * The delivery half of one mutation, inside its transaction.
   *
   * `undefined` for a content type without delivery, which is what keeps every
   * Stage 1-7 outcome byte-identical - and `before`/`after` are the rows the caller
   * already holds on each side of its own guarded write, never a re-read.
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
  const { withCreateSlugs, withUpdateSlugs } = createSlugNormalizer(
    contentTypeId,
    fields,
  );
  const idPrefixedSlug = hasIdPrefixedSlug(fields);

  const toRow = (row: Record<string, unknown>): ContentSelect<TDefinition> =>
    projectRow(row) as ContentSelect<TDefinition>;

  const galleryFieldNames = Object.keys(
    contentFileCollectionFields(definition),
  );

  const versionOf = (row: Record<string, unknown>): number =>
    typeof row.version === "number" ? row.version : 1;

  const slugOf = (row: null | Record<string, unknown>): null | string => {
    if (!row || slugField === null) return null;
    const value = row[slugField];

    return typeof value === "string" ? value : null;
  };

  const readOne = async (
    id: ContentId,
    database: ContentDatabase,
    { forUpdate = false }: { forUpdate?: boolean } = {},
  ): Promise<null | Record<string, unknown>> => {
    const query = database
      .select(ownSelection())
      .from(table)
      .where(eq(primaryCursor, id))
      .limit(1);
    const [row] = forUpdate ? await query.for("update") : await query;

    return row ?? null;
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
    // Read **after** the write and **inside** the transaction, so the snapshot
    // is the post-mutation state rather than the state the caller sent. A delete
    // is the one case where the rows are already gone, and the caller passes the
    // collections it read beforehand instead.
    const collections =
      operation === "delete"
        ? ((row.__collections as Record<string, unknown> | undefined) ?? {})
        : ((await store?.load(itemId, tx)) ?? {});

    const snapshot = contentRevisionSnapshot(definition, {
      ...row,
      ...collections,
      version,
    });

    const revisionId = await revisions.capture(tx, {
      actor,
      changedFields,
      // Pinned in the same statement batch as the revision: a snapshot naming a
      // file has to keep that file undeletable for as long as it is retained, or
      // "restore version 3" restores a broken image. Empty for every content
      // type with no file fields.
      fileIds: contentSnapshotFileIds(definition, snapshot),
      itemId,
      operation,
      restoredFromRevisionId,
      // Stamped with the version the record now holds, which for a delete is the
      // one it would have had - see `remove` below.
      snapshot,
      version,
    });

    // One revision, one audit entry, one transaction: the entry exists exactly
    // when the write does. It points at the revision rather than copying the
    // values, which the revision already holds.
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
   * Takes the source row's write lock, for a read-modify-write of a collection:
   * it reads the junction and child rows first, and that read has to be inside
   * the same lock as the write it feeds.
   */
  const lockRow = async (
    tx: ContentDatabase,
    id: ContentId,
  ): Promise<boolean> => {
    const [row] = await tx
      .select({ id: primaryCursor })
      .from(table)
      .where(eq(primaryCursor, id))
      .limit(1)
      .for("update");

    return row !== undefined;
  };

  /**
   * The conditional write every editorial mutation goes through.
   *
   * `WHERE id = $id AND version = $expected` is the whole locking mechanism:
   * two editors racing produce one `UPDATE` that matches and one that does not,
   * with no read-then-write window in between. The follow-up `SELECT` runs only
   * when nothing matched, to tell a deleted record (404) from a moved one (409)
   * - the same shape `transition` in the plain service already uses.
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

    if (row) return row;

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
   * Moves every language of one record with the record itself.
   *
   * Publishing an article means the article is published - in the languages it
   * has. Before this, a record's publish moved only the base row, so a localized
   * record stayed unreachable in every language and unindexed by search until each
   * translation was published separately: the AdminCP said "published" and the
   * canonical URL said "not published", and both were telling the truth about
   * different rows.
   *
   * Each language goes through the translation editorial layer rather than through
   * one bulk `UPDATE`, in this transaction. Two columns would be the wrong shortcut
   * twice over: a published language needs its delivery address reserved, or it is
   * marked published and still resolves nowhere, and its history should say when it
   * went out. Those transitions are guarded on state, so a language already in the
   * requested state is untouched and a republish stays a no-op for it.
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

  /**
   * Publish and unpublish, which guard on the *state* rather than the version.
   *
   * The state guard is what makes them idempotent, and idempotency is what makes
   * a retried queue task harmless. An `expectedVersion`, when supplied, is
   * `AND`ed on top rather than replacing it.
   *
   * A localized record moves its translations with it - see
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

      // `publishedAt` is never rewritten, so NULL under the row lock means
      // this is the record's first publication - read only when a content
      // notification rule wants to know.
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

        // The base row was already where it was asked to be - but its languages
        // may not be, and this is the only request that can say so. A record
        // published before publishing meant "publish the languages too" has a
        // published base row and draft translations, and nothing else would ever
        // reconcile them: the transition is guarded on the base row, so it would
        // short-circuit here for ever. Publishing means "make this published",
        // and each language's own guard keeps it a no-op once it is.
        const { entries, result: moved } = await cascadeAudited();
        // The record did not move, so there is no entry to fold into: each
        // language that did move is its own operation after all.
        await writeContentAuditEntries(c, tx, entries);

        return {
          changed: false,
          changedFields: [],
          operation,
          previousSlug: slugOf(current),
          restoredFromRevisionId: null,
          revisionId: null,
          // `changed` describes the base row, which did not move. The languages
          // that did are reported separately, so a caller can invalidate what it
          // has to: an idempotent transition that nonetheless published three
          // languages is not a no-op for search or for the sitemap.
          ...(moved === 0 ? {} : { movedTranslations: moved }),
          row: toRow(current),
          version: versionOf(current),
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

      // The moment an address becomes - or stops being - publicly addressable, which
      // is exactly when a slug earns its reservation. A publish reserves the current
      // slug; an unpublish leaves the history where it is, because the record is
      // coming back and its old URLs should redirect again when it does.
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
        return {
          changed: false,
          changedFields: [],
          operation: action,
          previousSlug: slugOf(current),
          restoredFromRevisionId: null,
          revisionId: null,
          row: toRow(current),
          version: versionOf(current),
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
   *
   * Checked rather than defaulted: a collection mutation is an edit of the record,
   * and defaulting the version would make this the one editorial write that
   * silently overwrites whatever it finds.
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

  const runCollection = async (
    itemId: ContentId,
    field: string,
    compute: (current: unknown[]) => unknown[],
    options: Partial<ContentEditorialWriteOptions> | undefined,
  ): Promise<ContentEditorialOutcome<TDefinition> | null> => {
    const write = assertWriteOptions(field, options);

    return await transact(write, async tx => {
      if (!(await lockRow(tx, itemId))) return null;

      const current = await store?.load(itemId, tx, [field]);
      const value = current?.[field];
      const next = compute(Array.isArray(value) ? value : []);

      return await editorial.update(
        itemId as ContentIdOf<TDefinition>,
        schemas.update.parse({
          [field]: next,
        }),
        { ...write, tx },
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
      // lock of its own - the guarded `UPDATE` inside `update` is the whole
      // story. It still needs the actor and the expected version, for the same
      // reason every other editorial write does.
      const write = assertWriteOptions(field, options);

      return await editorial.update(
        itemId as ContentIdOf<TDefinition>,
        { [field]: [...next] } as ContentUpdateInput<TDefinition>,
        write,
      );
    },
  };

  const { relations, repeatables } = contentCollectionKinds(
    definition,
    store?.fields ?? [],
  );

  const mutableRelations: Record<
    string,
    ContentEditorialRelationMethods<TDefinition>
  > = {};
  const mutableRepeatables: Record<
    string,
    ContentEditorialRepeatableMethods<TDefinition, never>
  > = {};

  for (const field of relations) {
    const fieldValue = definition.fields[field];
    mutableRelations[field] = buildContentRelationOperations({
      api: collectionApi,
      contentTypeId,
      field,
      strategy:
        fieldValue.kind === "relation"
          ? contentRelationStrategy(definition, fieldValue)
          : "serial",
    });
  }
  for (const field of repeatables) {
    mutableRepeatables[field] = buildContentRepeatableOperations({
      api: collectionApi,
      contentTypeId,
      field,
    }) as unknown as ContentEditorialRepeatableMethods<TDefinition, never>;
  }

  const editorial: ContentEditorialServiceBase<TDefinition> = {
    create: async (values, options) =>
      await transact(options, async tx => {
        const parsed = schemas.create.parse(values) as Record<string, unknown>;

        // The same re-check the plain service runs: a file id in a payload is an
        // assignment, and an upload that succeeded for one field proves nothing
        // about another.
        await assertContentFileReferences(c, definition, parsed, tx);
        await resolveContentContainerAssignment(tx, definition, parsed);
        await assertContentThreadPlacement(
          tx,
          { columns, definition, table },
          {
            id: null,
            values: parsed,
          },
        );

        // An `idPrefix` slug needs the id before the row exists.
        const reservedId = idPrefixedSlug
          ? requireContentId(
              definition.idStrategy,
              await reserveContentId(tx, table),
              contentTypeId,
            )
          : null;
        const [row] = await tx
          .insert(table)
          .values({
            ...toInsertColumns(
              fields,
              withCreateSlugs(parsed, { id: reservedId }),
            ),
            ...(reservedId === null ? {} : { id: reservedId }),
          })
          .returning(ownSelection());

        // In the same transaction as the row: a create that committed its
        // categories and rolled back its article would leave junction rows
        // pointing at nothing.
        const itemId = requireContentId(
          definition.idStrategy,
          row.id,
          contentTypeId,
        );
        if (store?.enabled) await store.write(tx, itemId, parsed);

        const version = versionOf(row);
        const revisionId = await capture(tx, {
          actor: options.actor,
          // Everything is new, so every path "changed" - which is what the
          // history should say about a create.
          changedFields: allPaths,
          operation: "create",
          row,
          version,
        });

        // A created row is a draft, so it reserves nothing - but its slug is still
        // checked against the reservations, because "that address belongs to an
        // article that moved" is far better heard now than at publish time.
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
      }),

    delete: async (id, options) =>
      await transact(options, async tx => {
        // Read before the `DELETE`: `ON DELETE CASCADE` takes the junction and
        // child rows with the record, so this is the last moment the history can
        // record what the record was related to.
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

        if (!row) {
          const [current] = await tx
            .select({ version: versionColumn })
            .from(table)
            .where(eq(primaryCursor, id))
            .limit(1);

          // Gone already is a 404 and not a conflict: the caller wanted the
          // record removed, and it is.
          if (!current) return null;

          throw new ContentVersionConflict({
            contentTypeId,
            currentVersion: versionOf(current),
            expectedVersion: options.expectedVersion,
            itemId: id,
          });
        }

        // The row is gone, so no version survives to hold this one. Recording
        // `version + 1` keeps the per-record history strictly increasing and
        // keeps the unique index meaningful - the alternative collides with the
        // revision that last wrote this version.
        const version = versionOf(row) + 1;
        const revisionId = await capture(tx, {
          actor: options.actor,
          auditLabel: label,
          changedFields: [],
          operation: "delete",
          row: { ...row, __collections: collections },
          version,
        });

        // History is deliberately **kept**: an incoming link to a deleted article is
        // exactly the diagnostic somebody will want, and the resolver answers 404
        // for it by reading the live record rather than by having forgotten the URL.
        // So there is nothing to write here - only a sitemap that has lost a line.
        const delivery = await applyDelivery(tx, {
          after: null,
          before: row,
          itemId: id,
        });
        await cancelContentSubmissions(tx, definition, id);
        await cancelCascadedContentSubmissions(c, tx, cascaded);
        await deleteContentFollows(tx, definition, id);
        await deleteContentViews(tx, definition, id);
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

        const current = await readOne(id, tx);
        if (!current) return null;

        // Currently declared fields only. A field the content type has since
        // dropped is ignored; one added since is absent, so the record keeps
        // what it has.
        const projected = projectRevisionSnapshot(
          definition,
          revision.snapshot,
        );

        const parsed = schemas.update.safeParse(projected);
        if (!parsed.success) {
          throw new ContentRevisionNotRestorable({
            contentTypeId,
            // Field names only - never the issue tree, which names internal
            // paths and is already described by the route's OpenAPI schema.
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

        // Made applicable to the record as it stands *before* anything is
        // compared: a child whose id is gone comes back as a new entry, and a
        // relation target that is gone stops the restore entirely rather than
        // letting it write half a state.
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

        // A restore is the one write whose file ids come from the past, so a
        // rejection means the field's rules changed after the snapshot was taken -
        // "this version no longer fits", not "your payload is wrong". The pin on
        // the revision guarantees the file still *exists*; whether it still
        // satisfies a `maxBytes` somebody has since lowered is a different
        // question, and the answer is the same 422 a dropped column gets.
        try {
          await assertContentFileReferences(c, definition, patch, tx, {
            existing: async () => Promise.resolve(patch),
          });
          await resolveContentContainerAssignment(tx, definition, patch);
        } catch (error) {
          if (
            !(error instanceof ContentFileReferenceError) &&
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

        const changedPaths = diffChangedPaths(fields, current, patch);
        const changedCollections = (await store?.diff(tx, id, patch)) ?? [];
        const changedFields = [
          ...changedPaths,
          ...changedCollections,
        ] as ContentChangedPath<TDefinition>[];

        if (changedFields.length === 0) {
          return {
            changed: false,
            changedFields,
            operation: "restore" as const,
            previousSlug: slugOf(current),
            // Nothing was restored, so nothing was restored *from*.
            restoredFromRevisionId: null,
            revisionId: null,
            row: toRow(current),
            version: versionOf(current),
          };
        }

        const row = await guardedWrite(
          tx,
          id,
          options.expectedVersion,
          changedPaths.length > 0
            ? changedPathsToColumns(fields, patch, changedPaths)
            : {},
        );
        if (!row) return null;

        if (changedCollections.length > 0) await store?.write(tx, id, patch);

        const version = versionOf(row);
        const newRevisionId = await capture(tx, {
          actor: options.actor,
          changedFields,
          operation: "restore",
          restoredFromRevisionId: revisionId,
          row,
          version,
        });

        // A restore that brings an older slug back moves the canonical URL exactly
        // like an edit does, so it retires the current address and redirects it at
        // the restored one. A restore that changed no slug writes nothing - which is
        // also why this runs after the guarded write rather than before it.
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
      mutableRepeatables as ContentEditorialServiceBase<TDefinition>["repeatable"],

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
      await transact(options, async tx => {
        // Parsed before the row is read, so an invalid payload never costs a
        // query. Slugs are normalised before the diff, so re-sending the stored
        // slug in a different case counts as no change.
        const patch = withUpdateSlugs(schemas.update.parse(values), { id });

        // Locked before the collections are read, so a collection mutation
        // derives its next state from the committed one. The version guard below
        // is still what decides the winner - the lock only makes the loser wait
        // long enough to be told it lost, instead of overwriting from a state it
        // read before the winner existed. Without collections the guarded `UPDATE`
        // alone serialises the write, so there is nothing to lock for.
        const current = await readOne(id, tx, {
          forUpdate: store?.enabled === true,
        });
        if (!current) return null;

        const changedPaths = diffChangedPaths(fields, current, patch);
        // Computed before the guarded write, so "nothing moved" is one decision:
        // a reorder to the order that is already stored is a no-op exactly like
        // re-sending an unchanged title.
        const changedCollections = (await store?.diff(tx, id, patch)) ?? [];
        const changedFields = [
          ...changedPaths,
          ...changedCollections,
        ] as ContentChangedPath<TDefinition>[];

        // A no-op is still a *successful* write from the caller's point of view,
        // but it must not bump the version or leave a revision: an editor who
        // pressed save twice has not created two versions of anything. The stale
        // `expectedVersion` is deliberately not checked here - there is nothing
        // to overwrite, so there is nothing to conflict about.
        if (changedFields.length === 0) {
          return {
            changed: false,
            changedFields,
            operation: "update" as const,
            previousSlug: slugOf(current),
            restoredFromRevisionId: null,
            revisionId: null,
            row: toRow(current),
            version: versionOf(current),
          };
        }

        await assertContentFileReferences(c, definition, patch, tx, {
          existing: async () => ({
            ...projectRow(current),
            ...(await store?.load(id, tx, galleryFieldNames)),
          }),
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
        await resolveContentContainerAssignment(tx, definition, patch);

        // The version guard runs **first**, before a single junction or child
        // row is touched. That ordering is the whole concurrency story: a writer
        // holding a stale `expectedVersion` fails here and leaves the
        // collections exactly as it found them, so there is no partial mutation
        // to roll back and no window where one writer's categories sit under
        // another writer's version.
        const row = await guardedWrite(
          tx,
          id,
          options.expectedVersion,
          changedPaths.length > 0
            ? changedPathsToColumns(fields, patch, changedPaths)
            : {},
        );
        if (!row) return null;

        if (changedCollections.length > 0) await store?.write(tx, id, patch);

        const version = versionOf(row);
        const revisionId = await capture(tx, {
          actor: options.actor,
          changedFields,
          operation: "update",
          row,
          version,
        });

        // After the guarded write, so the reservation is only taken by the writer
        // that actually won the version race - a loser throws above and leaves the
        // history exactly as it found it.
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
      }),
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
              base: async (values, tx) =>
                await editorial.create(
                  values as ContentCreateInput<TDefinition>,
                  {
                    actor: options.actor,
                    tx,
                  },
                ),
              idOf: outcome =>
                requireContentId(
                  definition.idStrategy,
                  (outcome.row as { id: unknown }).id,
                  contentTypeId,
                ),
              translation: async (itemId, locale, values, tx) => {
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
                    { actor: options.actor, tx },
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
