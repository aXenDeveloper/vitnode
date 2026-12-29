import type { SQL } from "drizzle-orm";
import type {
  PgColumn,
  PgTable,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import type { AuditChanges } from "../../lib/audit/const";
import type { PaginationCursorColumn } from "../../lib/with-pagination";
import type { ContentId, ContentIdOf } from "../ids";
import type { ContentActor } from "../revisions";
import type { ContentSchemas } from "../schemas";
import type {
  AnyContentTypeDefinition,
  ContentAdvancedValues,
  ContentChangedPath,
  ContentCreateInput,
  ContentDetail,
  ContentFieldMap,
  ContentFieldsOf,
  ContentFilterInput,
  ContentInnerFieldsOf,
  ContentLocalizedValues,
  ContentOrderableFieldName,
  ContentReferenceFieldName,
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
import type { ContentAuditAction } from "./audit";
import type {
  ContentDuplicateTranslationSource,
  ContentDuplicationMethods,
} from "./duplicate";
import type { ContentHeldFilesOptions } from "./files";
import type { ContentHistoricalOutcome } from "./historical-effects";
import type {
  ContentHistoricalCreateOptions,
  ResolvedContentHistoricalState,
} from "./historical-state";
import type { ContentPickerTarget } from "./references";
import type { ContentTranslationModel } from "./translation-model";
import type { ContentProvenanceTables } from "./types";
import type {
  ContentVisibilityMembers,
  ContentVisibilityMethods,
  ContentVisibilityOptions,
  ContentVisibilityResult,
} from "./visibility";

import { withPagination } from "../../lib/with-pagination";
import {
  cancelCascadedContentSubmissions,
  findCascadedContentSubmissions,
  hasCascadingContent,
} from "../approvals/server/cascade";
import { cancelContentSubmissions } from "../approvals/server/submissions";
import {
  CONTENT_DEFAULT_PAGE_SIZE,
  CONTENT_HISTORICAL_STATE_CODES,
  CONTENT_OPTIONS_LIMIT,
} from "../const";
import { resolveContentContainerAssignment } from "../containers/server/assignment";
import {
  assertContentNotTrashed,
  ContentEngineError,
  ContentHistoricalStateError,
} from "../errors";
import { contentIdKey, requireContentId } from "../ids";
import { orderableColumns } from "../registry";
import { deleteContentTags } from "../tags/server/associations";
import { CONTENT_TAGS_KEY } from "../tags/server/store";
import {
  deleteContentActivity,
  isContentThreadRoot,
  recordContentUpdateActivity,
} from "./activity";
import { resolveContentActor } from "./actor";
import {
  type ContentAdvancedStore,
  prepareCollectionWrite,
} from "./advanced-store";
import { createContentAttributionWithdrawal } from "./attributions";
import {
  contentAuditChanges,
  contentAuditLabel,
  contentPluginIdOf,
  recordContentAudit,
  resolveContentAuditLabel,
  withContentDuplicateAudit,
} from "./audit";
import { buildContentCollections } from "./collection-api";
import { takeOverContentHide } from "./content-actions-access";
import { runContentDuplicate } from "./duplicate";
import { createContentFileBindingRevocation } from "./file-bindings";
import { assertContentFileReferences, CONTENT_HELD_FILES } from "./files";
import { deleteContentFollows } from "./follows";
import { recordContentHistoricalEffects } from "./historical-effects";
import {
  lockContentHistoricalUsers,
  resolveContentHistoricalState,
} from "./historical-state";
import { insertContentRecord } from "./insert-record";
import { findContentLanguage } from "./language-resolver";
import {
  contentNotificationActorId,
  hasContentFirstPublicationRules,
  hasContentNotificationDependents,
  recordContentFirstPublication,
  recordContentNotificationCleanup,
} from "./notifications/intents";
import {
  buildFilterCondition,
  buildOrderColumn,
  buildSearchCondition,
  changedPathsToColumns,
  diffChangedPaths,
} from "./query";
import { contentRecordShape } from "./record-shape";
import {
  assertNoContentSelfReference,
  LABEL_PREFIX,
  resolveCollectionPickerTargets,
  resolveReferenceTargets,
  toLabel,
} from "./references";
import { assertContentThreadPlacement } from "./thread";
import { deleteContentViews } from "./views";
import {
  isInVisibilityState,
  visibilityChange,
  visibilityStateOf,
  visibilityValues,
} from "./visibility";

/** Display labels for `user` and `relation` values, keyed by field name. */
export type ContentLabels = Record<string, null | string>;

/** A list row: the base-table row plus display labels for its reference fields. */
export type ContentListRow<TDefinition> = ContentSelect<TDefinition> & {
  labels: ContentLabels;
};

/** Pagination metadata of a `findMany` page, cursor- or page-based. */
export interface ContentPageInfo {
  count: number;
  currentPage: null | number;

  endCursor: null | string;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  pageSize: number;
  startCursor: null | string;
  totalCount: number;
  totalPages: number;
}

export interface ContentFindManyArgs<TDefinition> {
  /** Equality filters, keyed by filterable field name. */
  filters?: ContentFilterInput<TDefinition>;
  orderBy?: {
    column?: ContentOrderableFieldName<TDefinition>;
    order?: "asc" | "desc";
  };
  /** Raw pagination query (`cursor`, `first`, `last`, `page`, `search`). */
  query?: {
    cursor?: string;
    first?: string;
    last?: string;
    page?: string;
    search?: string;
  };
  where?: SQL;
}

export type ContentDatabase = Omit<Context["var"]["db"], "$client">;

export interface ContentServiceOptions extends ContentHeldFilesOptions {
  /** Run inside an existing transaction. */
  tx?: ContentDatabase;
}

/** A write's new row and the field paths whose value actually changed. */
export interface ContentUpdateResult<TDefinition> {
  changedFields: ContentChangedPath<TDefinition>[];
  row: ContentSelect<TDefinition>;
}

export interface ContentRelationMethods<TDefinition, TRelatedId = ContentId> {
  /** Adds one target. A target already present is a no-op. */
  add: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemId: TRelatedId,
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
  /** The current targets, in stored order. */
  get: (
    itemId: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<TRelatedId[]>;
  /** Removes one target. A target that is not there is a no-op. */
  remove: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemId: TRelatedId,
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;

  reorder: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemIds: readonly TRelatedId[],
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
  /** Replaces the whole set. */
  set: (
    itemId: ContentIdOf<TDefinition>,
    relatedItemIds: readonly TRelatedId[],
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
}

export interface ContentRepeatableMethods<TDefinition, TName> {
  create: (
    itemId: ContentIdOf<TDefinition>,
    values: ContentValuesOf<ContentInnerFieldsOf<TDefinition, TName>>,
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
  /** Removes one child by its stable identifier. */
  delete: (
    itemId: ContentIdOf<TDefinition>,
    childId: number,
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
  /** The current children, in position order, each with its identifier. */
  list: (
    itemId: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<
    ContentRepeatableRow<ContentInnerFieldsOf<TDefinition, TName>>[]
  >;
  /** Rearranges the existing children. Refuses a non-permutation. */
  reorder: (
    itemId: ContentIdOf<TDefinition>,
    childIds: readonly number[],
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;

  set: (
    itemId: ContentIdOf<TDefinition>,
    rows: readonly ContentRepeatableInputRow<
      ContentInnerFieldsOf<TDefinition, TName>
    >[],
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;

  update: (
    itemId: ContentIdOf<TDefinition>,
    childId: number,
    values: Partial<ContentValuesOf<ContentInnerFieldsOf<TDefinition, TName>>>,
    options?: ContentWriteOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
}

export type ContentWriteOptions = ContentServiceOptions;

export interface ContentPublicationResult<TDefinition> {
  /**
   * `false` when the row was already in that state: no write happened, no event
   * was emitted, and nothing needs invalidating.
   */
  changed: boolean;

  publishedAt: Date | null;
  row: ContentSelect<TDefinition>;
}

export interface ContentPublicationMethods<TDefinition> {
  /**
   * Idempotent. Stamps `publishedAt` on the first `draft -> published`
   * transition and never rewrites it. `null` when the row does not exist.
   */
  publish: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentPublicationResult<TDefinition> | null>;
  /** Idempotent. Flips `status` only - `publishedAt` is left alone. */
  unpublish: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentPublicationResult<TDefinition> | null>;
}

/**
 * The typed repository of one content type, from `model.service(c)`.
 * Server-only.
 *
 * Validates input against the generated schemas and writes the base table,
 * its junction and child tables. It is deliberately low level: it emits no
 * events, records no revisions and expires no caches - and neither does
 * `model.editorialService`. Custom write paths must follow up the way the
 * generated routes do: `emitContentEvent`, or `contentPlainWriteEffects` /
 * `contentEditorialEffects` after an `editorialService` write.
 *
 * Publication, visibility and duplication methods exist only when the
 * definition enables them.
 */
export type ContentService<TDefinition> = ContentServiceBase<TDefinition> &
  ContentVisibilityMembers<TDefinition, ContentVisibilityMethods<TDefinition>> &
  (TDefinition extends { duplication: { enabled: true } }
    ? ContentDuplicationMethods<TDefinition>
    : Partial<Record<keyof ContentDuplicationMethods<TDefinition>, never>>) &
  (TDefinition extends { publication: { enabled: true } }
    ? ContentPublicationMethods<TDefinition>
    : Partial<Record<keyof ContentPublicationMethods<TDefinition>, never>>);

export interface ContentServiceBase<TDefinition> {
  /** The advanced collections of one record. Two queries per collection field. */
  advanced: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentAdvancedValues<TDefinition>>;

  /** Only the named to-many relations and repeatables of one record. */
  advancedFields: (
    id: ContentIdOf<TDefinition>,
    fields: readonly string[],
    options?: ContentServiceOptions,
  ) => Promise<Record<string, unknown>>;
  /** Throws a `ZodError` if `values` does not satisfy `schemas.create`. */
  create: (
    values: ContentCreateInput<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentSelect<TDefinition>>;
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
   * A content type with `editorial` needs the method of the same name on
   * `model.editorialService`, which records the revision.
   *
   * For a content type with `tags`, `values.tags` holds tag ids in display order,
   * at most as many as `contentTagLimitOf` answers.
   *
   * @throws {ContentHistoricalStateError} When `state` can't be stored. Thrown
   * before anything is written; branch on `code`.
   * @throws {ZodError} When `values` does not satisfy `schemas.create`.
   */
  createHistorical: (
    values: ContentCreateInput<TDefinition> & ContentTagValues<TDefinition>,
    options: ContentHistoricalCreateOptions,
  ) => Promise<ContentHistoricalOutcome<TDefinition>>;
  /** Deletes a record and returns the deleted row, or `null` when it did not exist. */
  delete: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentSelect<TDefinition> | null>;
  /** The base-table row, or `null`. */
  findById: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentSelect<TDefinition> | null>;

  /** The base-table row plus its to-many relations and repeatables, or `null`. */
  findDetail: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentDetail<TDefinition> | null>;
  /** One page of rows with labels, filtered, ordered and searched as the admin list is. */
  findMany: (args?: ContentFindManyArgs<TDefinition>) => Promise<{
    edges: ContentListRow<TDefinition>[];
    pageInfo: ContentPageInfo;
  }>;

  findRowById: (
    id: ContentIdOf<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentListRow<TDefinition> | null>;

  /**
   * Picker options for a `relation` or `user` field: matching `search`, or the
   * given `ids` when resolving current values.
   */
  options: (
    field: ContentReferenceFieldName<TDefinition>,
    search?: string,
    ids?: readonly ContentId[],
  ) => Promise<{ color?: string; label: string; value: ContentId }[]>;

  /** Typed operations on each to-many relation, keyed by field name. */
  relations: {
    [K in ContentRelationCollectionName<TDefinition>]: ContentRelationMethods<
      TDefinition,
      ContentReferenceIdOf<ContentFieldsOf<TDefinition>[K]>
    >;
  };
  /**
   * Typed repeatable operations, keyed by the content type's actual repeatable
   * field names - each one carrying its own child shape.
   */
  repeatable: {
    [K in ContentRepeatableFieldName<TDefinition>]: ContentRepeatableMethods<
      TDefinition,
      K
    >;
  };
  /** Throws a `ZodError` if `values` does not satisfy `schemas.update`. */
  update: (
    id: ContentIdOf<TDefinition>,
    values: ContentUpdateInput<TDefinition>,
    options?: ContentServiceOptions,
  ) => Promise<ContentUpdateResult<TDefinition> | null>;
}

/**
 * Everything `createContentService` derives from the definition and the model's
 * tables alone. `model.service(c)` builds a service several times per request,
 * so this is cached on the column map, which a model creates once, and only
 * reused when every input is the same object.
 */
interface ContentServiceShape {
  advanced: ContentAdvancedStore | undefined;
  collectionReferences: Record<string, ContentPickerTarget>;
  definition: AnyContentTypeDefinition;
  filterableFields: ContentFieldMap;
  localizedReferences: [string, ContentPickerTarget][];
  orderable: ReturnType<typeof orderableColumns>;
  record: ReturnType<typeof contentRecordShape>;
  references: ReturnType<typeof resolveReferenceTargets>;
  searchColumns: PgColumn[];
  table: PgTableWithColumns<TableConfig>;
  translationColumns: Record<string, PgColumn> | undefined;
  translationSearchColumns: PgColumn[];
}

const contentServiceShapes = new WeakMap<object, ContentServiceShape>();

const contentServiceShape = ({
  advanced,
  columns,
  definition,
  table,
  translationColumns,
}: {
  advanced: ContentAdvancedStore | undefined;
  columns: Record<string, PgColumn>;
  definition: AnyContentTypeDefinition;
  table: PgTableWithColumns<TableConfig>;
  translationColumns: Record<string, PgColumn> | undefined;
}): ContentServiceShape => {
  const cached = contentServiceShapes.get(columns);
  if (
    cached?.definition === definition &&
    cached.table === table &&
    cached.advanced === advanced &&
    cached.translationColumns === translationColumns
  ) {
    return cached;
  }

  const record = contentRecordShape(definition, columns, table);
  const { fields, collectionFields } = record;
  const references = resolveReferenceTargets(definition, table, columns);
  // Kept apart from the to-one references: a to-many field has no column to
  // join the list query through, so only the picker reads these.
  const collectionReferences = resolveCollectionPickerTargets(
    definition,
    field => advanced?.targetTable(field) ?? null,
  );
  const isSharedField = (name: string): boolean => fields[name] !== undefined;

  const shape: ContentServiceShape = {
    advanced,
    collectionReferences,
    definition,
    filterableFields: { ...fields, ...collectionFields },
    record,
    // The references whose label is on the target's translation table only.
    // Both maps: without the to-many half a picker would offer bare
    // identifiers. Empty when every target title is shared, which keeps the
    // language registry out of the query plan.
    localizedReferences: [
      ...Object.entries(references),
      ...Object.entries(collectionReferences),
    ].filter(([, target]) => target.localizedLabel !== undefined),
    orderable: orderableColumns(definition),
    references,
    searchColumns: definition.admin.list.searchableFields
      .filter(isSharedField)
      .map(name => columns[name]),
    table,
    translationColumns,
    translationSearchColumns: translationColumns
      ? definition.admin.list.searchableFields
          .filter(name => !isSharedField(name))
          .map(name => translationColumns[name])
      : [],
  };

  contentServiceShapes.set(columns, shape);

  return shape;
};

/**
 * Builds the typed repository behind `ContentModel.service`. Plugins use the model's `service` factory instead,
 * which passes the right tables and columns.
 */
export const createContentService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  advanced,
  c,
  columns,
  definition,
  provenance,
  schemas,
  table,
  translation,
}: {
  advanced?: ContentAdvancedStore;
  c: Context;
  columns: Record<string, PgColumn>;
  definition: TDefinition;
  /** Needed by a content type with `historicalAttribution` or `attachmentBindings`. */
  provenance?: ContentProvenanceTables;
  schemas: ContentSchemas<TDefinition>;
  table: PgTableWithColumns<TableConfig>;
  translation?: {
    columns: Record<string, PgColumn>;
    model?: () => ContentTranslationModel<TDefinition>;
    table: PgTable;
  };
}): ContentService<TDefinition> => {
  const {
    collectionReferences,
    filterableFields,
    localizedReferences,
    orderable,
    references,
    searchColumns,
    record: {
      fields,
      galleryFieldNames,
      idPrefixedSlug,
      ownSelection,
      projectRow,
      readOne,
      withCreateSlugs,
      withUpdateSlugs,
    },
    translationSearchColumns,
  } = contentServiceShape({
    advanced,
    columns,
    definition,
    table,
    translationColumns: translation?.columns,
  });
  const store = advanced;
  const contentTypeId = definition.id;
  const primaryCursor = columns.id as PaginationCursorColumn;
  const publication = definition.publication.enabled;
  const withdrawAttributions = createContentAttributionWithdrawal(
    definition,
    provenance?.attributions,
  );
  const revokeFileBindings = createContentFileBindingRevocation(
    definition,
    provenance?.fileBindings,
  );

  const searchCondition = (term: string | undefined): SQL | undefined => {
    const shared = buildSearchCondition(searchColumns, term);
    const localizedMatch = buildSearchCondition(translationSearchColumns, term);
    const localized =
      translation && localizedMatch
        ? sql`exists (select 1 from ${translation.table} where ${and(
            eq(translation.columns.itemId, primaryCursor),
            localizedMatch,
          )})`
        : undefined;

    return shared && localized ? or(shared, localized) : (shared ?? localized);
  };

  const db = (options?: ContentServiceOptions): ContentDatabase =>
    options?.tx ?? c.get("db");

  // An editorial content type is audited by its revision captures instead.
  const auditing = definition.audit.enabled && !definition.editorial.enabled;
  const hasProvenance =
    definition.provenance.attributions !== null ||
    definition.provenance.fileBindings !== null;

  const auditLabel = async (
    tx: ContentDatabase,
    itemId: ContentId,
    row: null | Record<string, unknown>,
  ): Promise<null | string> => {
    const translationModel = translation?.model;

    return await resolveContentAuditLabel(
      definition,
      row,
      translationModel
        ? async () =>
            await translationModel().findByLocale(
              itemId as ContentIdOf<TDefinition>,
              definition.localization.defaultLocale,
              { tx },
            )
        : undefined,
    );
  };

  /** Records one plain write, in its transaction. */
  const audit = async (
    tx: ContentDatabase,
    {
      action,
      actor = resolveContentActor(c),
      changedFields,
      changes,
      itemId,
      label,
      metadata,
      row,
    }: {
      action: ContentAuditAction;
      actor?: ContentActor;
      changedFields?: readonly string[];
      changes?: AuditChanges | null;
      itemId: ContentId;
      label?: null | string;
      metadata?: Record<string, unknown>;
      row: null | Record<string, unknown>;
    },
  ): Promise<void> => {
    if (!auditing) return;

    await recordContentAudit(c, tx, {
      action,
      actor,
      changedFields,
      changes,
      definition,
      itemId,
      label: label === undefined ? await auditLabel(tx, itemId, row) : label,
      metadata,
      pluginId: contentPluginIdOf(c, definition),
    });
  };

  /** A transaction whenever the write is audited, so the entry is atomic with it. */
  const auditedTransaction = async <TResult>(
    options: ContentServiceOptions | undefined,
    body: (tx: ContentDatabase) => Promise<TResult>,
  ): Promise<TResult> =>
    options?.tx || !auditing
      ? await body(db(options))
      : await c.get("db").transaction(async tx => await body(tx));

  const toRow = (row: Record<string, unknown>): ContentSelect<TDefinition> =>
    projectRow(row) as ContentSelect<TDefinition>;

  const splitLabels = (
    row: Record<string, unknown>,
  ): ContentListRow<TDefinition> => {
    const labels: ContentLabels = {};
    const values: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(row)) {
      if (key.startsWith(LABEL_PREFIX)) {
        labels[key.slice(LABEL_PREFIX.length)] = toLabel(value);
        continue;
      }
      values[key] = value;
    }

    return { ...projectRow(values), labels } as ContentListRow<TDefinition>;
  };

  const viewerLocale = (): string | undefined => {
    const i18n: undefined | { resolveLocale: () => string } = c.get("i18n");

    return i18n?.resolveLocale();
  };

  const labelLanguages = async (): Promise<{
    byDefaultLocale: Map<string, null | number>;
    viewer: null | number;
  }> => {
    const byDefaultLocale = new Map<string, null | number>();
    if (localizedReferences.length === 0) {
      return { byDefaultLocale, viewer: null };
    }

    const locale = viewerLocale();
    const viewer =
      locale === undefined ? null : await findContentLanguage(c, locale);

    for (const [, target] of localizedReferences) {
      const defaultLocale = target.localizedLabel?.defaultLocale;
      if (defaultLocale === undefined || byDefaultLocale.has(defaultLocale)) {
        continue;
      }

      const language = await findContentLanguage(c, defaultLocale);
      byDefaultLocale.set(defaultLocale, language?.id ?? null);
    }

    return { byDefaultLocale, viewer: viewer?.id ?? null };
  };

  /** A join the label of one reference field needs to be readable. */
  interface ReferenceJoin {
    on: SQL | undefined;
    table: PgTable;
  }

  /** How one reference field's label is selected, searched and ordered. */
  interface ReferenceLabel {
    joins: ReferenceJoin[];
    label: PgColumn | SQL<null | string>;
    /** The real columns behind {@link ReferenceLabel.label}, for `ilike`. */
    searchColumns: PgColumn[];
  }

  const labelSelection = (
    target: ContentPickerTarget,
    languages: {
      byDefaultLocale: Map<string, null | number>;
      viewer: null | number;
    },
  ): ReferenceLabel => {
    const plain: ReferenceLabel = {
      joins: [],
      label: target.labelColumn,
      searchColumns: [target.labelColumn],
    };
    const localized = target.localizedLabel;
    if (!localized) return plain;

    const fallbackId =
      languages.byDefaultLocale.get(localized.defaultLocale) ?? null;
    const wanted = [
      { languageId: languages.viewer, source: localized.viewer },
      // Skipped when the reader is already in the target's own language.
      ...(fallbackId !== null && fallbackId !== languages.viewer
        ? [{ languageId: fallbackId, source: localized.fallback }]
        : []),
    ].filter(
      (entry): entry is { languageId: number; source: typeof entry.source } =>
        entry.languageId !== null,
    );

    if (wanted.length === 0) return plain;

    return {
      joins: wanted.map(({ languageId, source }) => ({
        on: and(
          eq(source.itemColumn, target.idColumn),
          eq(source.languageColumn, languageId),
        ),
        table: source.aliased,
      })),
      label: sql<null | string>`coalesce(${sql.join(
        wanted.map(({ source }) => source.labelColumn),
        sql`, `,
      )})`,
      searchColumns: wanted.map(({ source }) => source.labelColumn),
    };
  };

  /** {@link labelSelection} for every reference field, in one registry read. */
  const referenceLabels = async (): Promise<Record<string, ReferenceLabel>> => {
    const languages = await labelLanguages();

    return Object.fromEntries(
      Object.entries(references).map(([name, target]) => [
        name,
        labelSelection(target, languages),
      ]),
    );
  };

  /** The row and its reference labels: one LEFT JOIN per reference field. */
  const selectWithLabels = (
    database: ContentDatabase,
    labels: Record<string, ReferenceLabel>,
    extra: Record<string, PgColumn | SQL<null | string>> = {},
  ) => {
    const selection: Record<string, PgColumn | SQL<null | string>> = {
      ...ownSelection(),
      ...Object.fromEntries(
        Object.entries(labels).map(([name, entry]) => [
          `${LABEL_PREFIX}${name}`,
          entry.label,
        ]),
      ),
      // Last, so no content field can shadow it.
      ...extra,
    };

    let builder = database.select(selection).from(table).$dynamic();

    for (const [name, target] of Object.entries(references)) {
      builder = builder.leftJoin(
        target.aliased,
        eq(target.owner, target.idColumn),
      );
      // Joined on `(itemId, languageId)`, the translation table's primary key,
      // so a page keeps exactly the rows the base query selected.
      for (const join of labels[name].joins) {
        builder = builder.leftJoin(join.table, join.on);
      }
    }

    return builder;
  };

  /** Reads the generated column off a raw row, before it is cast to a select. */
  const publishedAtOf = (row: Record<string, unknown>): Date | null => {
    const value = row.publishedAt;

    return value instanceof Date ? value : null;
  };

  /**
   * One conditional UPDATE does the whole job: the `WHERE` clause is what makes
   * the transition atomic, so two concurrent publishes cannot both stamp
   * `publishedAt`, and no read-then-write race exists. The extra SELECT only
   * runs when nothing matched, to tell "already in that state" from "no such
   * row" - a distinction the route turns into 200 vs 404.
   */
  const transition = async (
    id: ContentId,
    options: ContentServiceOptions | undefined,
    values: Record<string, unknown>,
    guard: SQL,
  ): Promise<ContentPublicationResult<TDefinition> | null> =>
    await auditedTransaction(options, async database => {
      if (definition.trash.enabled) {
        const [locked] = await database
          .select({ trashedAt: columns.trashedAt })
          .from(table)
          .where(eq(primaryCursor, id))
          .limit(1)
          .for("update");
        assertContentNotTrashed(locked, { contentTypeId, itemId: id });
      }
      const [row] = await database
        .update(table)
        .set(values)
        .where(and(eq(primaryCursor, id), guard))
        .returning(ownSelection());

      if (row) {
        await audit(database, {
          action: values.status === "published" ? "published" : "unpublished",
          itemId: id,
          row,
        });

        return {
          changed: true,
          publishedAt: publishedAtOf(row),
          row: toRow(row),
        };
      }

      const current = await readOne(id, database);

      return current
        ? {
            changed: false,
            publishedAt: publishedAtOf(current),
            row: toRow(current),
          }
        : null;
    });

  const publish = async (
    id: ContentId,
    options: ContentServiceOptions | undefined,
  ): Promise<ContentPublicationResult<TDefinition> | null> =>
    await transition(
      id,
      options,
      {
        // COALESCE, so a republish keeps the original date. `publishedAt` is
        // the first-published timestamp and is never rewritten.
        publishedAt: sql`coalesce(${columns.publishedAt}, now())`,
        status: "published",
      },
      ne(columns.status, "published"),
    );

  const publicationMethods: ContentPublicationMethods<TDefinition> = {
    publish: async (id, options) => {
      if (!hasContentFirstPublicationRules(c, definition)) {
        return await publish(id, options);
      }

      // A first publication stores its notification intent in the same
      // transaction. `publishedAt` is never rewritten, so "it was NULL under
      // the row lock" is what tells a first publication from a republish.
      return await inTransaction(options, async tx => {
        const [before] = await tx
          .select({ publishedAt: columns.publishedAt })
          .from(table)
          .where(eq(primaryCursor, id))
          .limit(1)
          .for("update");
        const result = await publish(id, { ...options, tx });
        if (result?.changed && before?.publishedAt === null) {
          await recordContentFirstPublication(c, tx, {
            actorId: contentNotificationActorId(
              c,
              (options as undefined | { actor?: { userId: null | number } })
                ?.actor,
            ),
            definition,
            itemId: id,
          });
        }

        return result;
      });
    },

    unpublish: async (id, options) =>
      await transition(
        id,
        options,
        { status: "draft" },
        eq(columns.status, "published"),
      ),
  };

  const visibilityTransition = async (
    id: ContentId,
    action: ContentVisibilityAction,
    options: ContentVisibilityOptions | undefined,
  ): Promise<ContentVisibilityResult<TDefinition> | null> =>
    await inTransaction(options, async tx => {
      const [current] = await tx
        .select(ownSelection())
        .from(table)
        .where(eq(primaryCursor, id))
        .limit(1)
        .for("update");
      if (!current) return null;
      assertContentNotTrashed(current, { contentTypeId, itemId: id });

      if (isInVisibilityState(action, current)) {
        const row =
          action === "hide"
            ? await takeOverContentHide(
                tx,
                { columns, definition, table },
                current,
                options?.actorUserId,
              )
            : current;

        return {
          changed: false,
          ...visibilityStateOf(row),
          row: toRow(row),
          visibility: visibilityChange({
            actorUserId: options?.actorUserId,
            after: row,
            before: current,
          }),
        };
      }

      const [row] = await tx
        .update(table)
        .set(visibilityValues(action, options?.actorUserId))
        .where(eq(primaryCursor, id))
        .returning(ownSelection());
      if (!row) return null;

      await audit(tx, {
        action: action === "hide" ? "hidden" : "unhidden",
        itemId: id,
        row,
      });

      return {
        changed: true,
        ...visibilityStateOf(row),
        row: toRow(row),
        visibility: visibilityChange({
          actorUserId: options?.actorUserId,
          after: row,
          before: current,
        }),
      };
    });

  const hideableMethods: ContentVisibilityMethods<TDefinition> = {
    hide: async (id, options) =>
      await visibilityTransition(id, "hide", options),
    unhide: async (id, options) =>
      await visibilityTransition(id, "unhide", options),
  };

  /**
   * Runs `body` in the caller's transaction, or in one opened for it: a base
   * row must not commit with half its categories. Without collections the
   * single statement needs no transaction.
   */
  const transact = async <TResult>(
    options: ContentServiceOptions | undefined,
    body: (tx: ContentDatabase) => Promise<TResult>,
  ): Promise<TResult> => {
    if (options?.tx) return await body(options.tx);
    // An audited write opens one too: its entry has to commit with it. So do
    // the attribution and the file bindings a write may end.
    if (!store?.enabled && !auditing && !hasProvenance) {
      return await body(c.get("db"));
    }

    return await c.get("db").transaction(async tx => await body(tx));
  };

  /**
   * Always a transaction, even for a content type with no collections: a
   * collection mutation is a read-modify-write.
   */
  const inTransaction = async <TResult>(
    options: ContentServiceOptions | undefined,
    body: (tx: ContentDatabase) => Promise<TResult>,
  ): Promise<TResult> =>
    options?.tx
      ? await body(options.tx)
      : await c.get("db").transaction(async tx => await body(tx));

  /**
   * Locks the source record, reads one collection and applies what `compute`
   * makes of it, in one transaction. `SELECT ... FOR UPDATE` comes first, so
   * two concurrent `add` calls serialise on the row - across API instances too
   * - instead of both reading the same list and losing one addition.
   */
  const runCollection = async (
    itemId: ContentId,
    field: string,
    compute: (current: unknown[]) => unknown[],
    options: ContentServiceOptions | undefined,
  ): Promise<ContentUpdateResult<TDefinition> | null> =>
    await inTransaction(options, async tx => {
      const locked = await readOne(itemId, tx, { forUpdate: true });
      if (!locked) return null;

      const current = await store?.load(itemId, tx, [field]);
      const value = current?.[field];
      const next = compute(Array.isArray(value) ? value : []);

      return await applyPatch(
        tx,
        itemId,
        schemas.update.parse({ [field]: next }),
        locked,
      );
    });

  const collectionApi = {
    read: async (itemId: ContentId, field: string, options: unknown) => {
      const loaded = await store?.load(
        itemId,
        db(options as ContentServiceOptions | undefined),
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
      options: ContentServiceOptions | undefined,
    ) =>
      // `set` replaces the whole collection, so it never reads and cannot lose a
      // concurrent write. It still goes through `update`, which locks.
      await service.update(
        itemId as ContentIdOf<TDefinition>,
        { [field]: [...next] } as ContentUpdateInput<TDefinition>,
        options,
      ),
  };

  const { relations: mutableRelations, repeatable: mutableRepeatables } =
    buildContentCollections(definition, store?.fields ?? [], collectionApi);

  // `historical` is an argument of its own, so nothing in `create`'s options
  // can ask for it.
  const createRecord = async (
    tx: ContentDatabase,
    values: ContentCreateInput<TDefinition>,
    {
      existing,
      historical,
    }: {
      existing?: ContentHeldFilesOptions[typeof CONTENT_HELD_FILES];
      historical?: ResolvedContentHistoricalState & { actor: ContentActor };
    },
  ): Promise<ContentSelect<TDefinition>> => {
    // A plugin can call the service directly, and then this is the only
    // validation before Drizzle. Only the parsed result is written.
    const parsed = schemas.create.parse(values) as Record<string, unknown>;
    if (historical) {
      await lockContentHistoricalUsers(tx, definition, historical);
    }

    const { itemId, row } = await insertContentRecord(
      c,
      tx,
      {
        columns,
        definition,
        fields,
        idPrefixedSlug,
        ownSelection,
        store,
        systemValues: historical?.columns,
        table,
        withCreateSlugs,
      },
      parsed,
      existing,
    );

    await audit(tx, {
      action: "created",
      actor: historical?.actor,
      changedFields: Object.keys(parsed),
      itemId,
      // Never the translation's: a record's translations are written after it.
      label: contentAuditLabel(definition, row),
      metadata: historical?.auditMetadata,
      row,
    });

    return toRow(row);
  };

  const service: ContentServiceBase<TDefinition> = {
    advanced: async (id, options) =>
      ((await store?.load(id, db(options))) ??
        {}) as ContentAdvancedValues<TDefinition>,

    advancedFields: async (id, wanted, options) =>
      (await store?.load(id, db(options), wanted)) ?? {},

    create: async (values, options) =>
      await transact(
        options,
        async tx =>
          await createRecord(tx, values, {
            existing: options?.[CONTENT_HELD_FILES],
          }),
      ),

    createHistorical: async (values, { actor, state, tx }) => {
      if (definition.editorial.enabled) {
        throw new ContentHistoricalStateError(
          "This content type keeps revisions. Use `createHistorical` of `model.editorialService`, which records one.",
          {
            code: CONTENT_HISTORICAL_STATE_CODES.unsupported,
            contentTypeId,
            field: null,
          },
        );
      }
      const historical = {
        ...resolveContentHistoricalState(c, definition, state),
        actor,
      };

      return await inTransaction({ tx }, async database => {
        const row = await createRecord(database, values, { historical });

        return {
          maintenance: await recordContentHistoricalEffects(c, database, {
            definition,
            historical,
            row,
          }),
          revisionId: null,
          row,
        };
      });
    },

    delete: async (id, options) => {
      const remove = async (database: ContentDatabase) => {
        // Read first: a localized title goes with the translation rows.
        const translated =
          auditing && definition.localization.enabled
            ? await auditLabel(database, id, null)
            : null;
        const cascaded = await findCascadedContentSubmissions(
          c,
          database,
          { columns, definition, table },
          id,
        );
        const [row] = await database
          .delete(table)
          .where(eq(primaryCursor, id))
          .returning(ownSelection());
        if (!row) return null;

        await cancelContentSubmissions(database, definition, id);
        await cancelCascadedContentSubmissions(c, database, cascaded);
        await deleteContentFollows(database, definition, id);
        await deleteContentViews(database, definition, id);
        await deleteContentActivity(database, definition, id);
        if (definition.tags.enabled) {
          await deleteContentTags(database, definition.id, [contentIdKey(id)]);
        }
        await recordContentNotificationCleanup(c, database, {
          definition,
          itemId: id,
        });
        await audit(database, {
          action: "deleted",
          itemId: id,
          label: translated ?? contentAuditLabel(definition, row),
          row,
        });

        return toRow(row);
      };

      // The notification cleanup, the follow cleanup and the submissions of
      // cascaded content must commit with the delete.
      return hasContentNotificationDependents(c, definition) ||
        hasCascadingContent(c, definition) ||
        definition.follow.enabled ||
        definition.tags.enabled
        ? await inTransaction(options, remove)
        : await auditedTransaction(options, remove);
    },

    findById: async (id, options) => {
      const row = await readOne(id, db(options));

      return row ? toRow(row) : null;
    },

    findRowById: async (id, options) => {
      const labels = await referenceLabels();
      const [row] = await selectWithLabels(db(options), labels)
        .where(eq(primaryCursor, id))
        .limit(1);

      return row ? splitLabels(row) : null;
    },

    findDetail: async (id, options) => {
      const database = db(options);
      const row = await readOne(id, database);
      if (!row) return null;

      return {
        ...toRow(row),
        ...(await store?.load(id, database)),
      } as ContentDetail<TDefinition>;
    },

    findMany: async ({ filters = {}, orderBy, query = {}, where } = {}) => {
      const conditions = [
        where,
        // Records in the Recycle Bin are listed by the bin, not with the live ones.
        definition.trash.enabled ? isNull(columns.trashedAt) : undefined,
        buildFilterCondition({
          columns,
          contentTypeId,
          fields: filterableFields,
          // Typed per field for callers; the allowlist check inside stays as
          // defence in depth for anything that arrives from a query string.
          filters: filters,
          membership: store?.membershipCondition,
          publication,
          visibility: definition.visibility.enabled,
        }),
        searchCondition(query.search),
      ].filter((item): item is SQL => item !== undefined);

      const combined =
        conditions.length > 1 ? and(...conditions) : conditions[0];

      // Before the page query, so the language registry is read once per list.
      const labels = await referenceLabels();

      const data = await withPagination({
        c,
        // Folded into `where` above: `withPagination` would not escape it.
        params: { query: { ...query, search: undefined } },
        primaryCursor,
        orderBy: {
          column: buildOrderColumn({
            columns,
            contentTypeId,
            fallback: definition.admin.list.defaultOrderBy,
            orderBy: orderBy?.column,
            orderable,
          }),
          order: orderBy?.order ?? definition.admin.list.defaultOrder,
        },
        table,
        where: combined,
        query: async ({
          cursorSelection,
          limit,
          offset,
          orderBy: order,
          where: rowWhere,
        }) =>
          // The cursor value is read in the same statement, so it records where
          // the row was rather than where it has since moved.
          await selectWithLabels(c.get("db"), labels, cursorSelection)
            .where(rowWhere)
            .orderBy(order)
            .limit(
              typeof limit === "number" ? limit : CONTENT_DEFAULT_PAGE_SIZE,
            )
            .offset(offset),
      });

      return {
        edges: data.edges.map(splitLabels),
        pageInfo: data.pageInfo,
      };
    },

    options: async (fieldName, search, ids) => {
      // A to-many target resolves through its junction.
      const target = references[fieldName] ?? collectionReferences[fieldName];
      if (!target) {
        throw new ContentEngineError(
          `Field "${fieldName}" is not a relation or user field.`,
          { contentTypeId },
        );
      }

      // Empty `ids` has an empty answer: a form holding no references must not
      // be handed the first 50 rows.
      if (ids?.length === 0) return [];

      // A `user` picker shows a face and a handle; a `relation` target has
      // neither.
      const user = target.userColumns;
      // Searched and ordered by what the label is read from, so a localized
      // target's picker matches what the reader sees.
      const {
        joins,
        label,
        searchColumns: searchable,
      } = labelSelection(target, await labelLanguages());

      let builder = c
        .get("db")
        .select({
          label,
          value: target.idColumn,
          ...(user
            ? { avatarColor: user.avatarColor, nameCode: user.nameCode }
            : {}),
          // The swatch of a target that declares `admin.colorField`.
          ...(target.colorColumn ? { color: target.colorColumn } : {}),
        })
        .from(target.aliased)
        .$dynamic();

      for (const join of joins) {
        builder = builder.leftJoin(join.table, join.on);
      }

      const rows = await builder
        // A person is searched by handle as well as by name.
        .where(
          ids
            ? inArray(target.idColumn, [...ids])
            : buildSearchCondition(
                user ? [...searchable, user.nameCode] : searchable,
                search,
              ),
        )
        .orderBy(label)
        // A record may hold more references than a picker would ever list.
        .limit(ids ? ids.length : CONTENT_OPTIONS_LIMIT);

      return rows.map(row => {
        const value: ContentId =
          typeof row.value === "number" ? row.value : String(row.value);
        const entry = row as Record<string, unknown>;

        const color = target.colorColumn ? toLabel(entry.color) : null;

        return {
          label: toLabel(row.label) ?? String(value),
          value,
          ...(user
            ? {
                avatarColor: toLabel(entry.avatarColor) ?? "",
                nameCode: toLabel(entry.nameCode) ?? "",
              }
            : {}),
          // Omitted when null or blank: both mean no colour to a swatch.
          ...(color === null || color === "" ? {} : { color }),
        };
      });
    },

    relations:
      mutableRelations as unknown as ContentServiceBase<TDefinition>["relations"],

    repeatable: mutableRepeatables as ContentService<TDefinition>["repeatable"],

    update: async (id, values, options) =>
      await transact(options, async tx => {
        // Parsed before the row is read, so an invalid payload never costs a
        // query. Slugs normalised before the diff, so a different case is no
        // change.
        const patch = withUpdateSlugs(schemas.update.parse(values), { id });

        // The parent lock serialises writers before reading any children.
        const current = await readOne(id, tx, {
          forUpdate: store?.enabled === true,
        });
        return current ? await applyPatch(tx, id, patch, current) : null;
      }),
  };

  /**
   * Applies an already-parsed patch to a locked row. Split out of `update` so
   * the collection helpers can lock, read and apply without leaving the
   * transaction, or two concurrent `add` calls would each write a list that
   * never saw the other's.
   */
  const applyPatch = async (
    tx: ContentDatabase,
    id: ContentId,
    patch: Record<string, unknown>,
    current: Record<string, unknown>,
  ): Promise<ContentUpdateResult<TDefinition> | null> => {
    assertContentNotTrashed(current, { contentTypeId, itemId: id });
    const changedPaths = diffChangedPaths(fields, current, patch);
    // Before anything is written, so "nothing moved" is decided once.
    const collections = await prepareCollectionWrite(store, tx, id, patch);
    const changedFields = [...changedPaths, ...collections.fields];

    // Skipped so `updatedAt` and the `content.*.updated` event stay honest. A
    // reorder to the stored order lands here.
    if (changedFields.length === 0) {
      return {
        changedFields: changedFields as ContentChangedPath<TDefinition>[],
        row: toRow(current),
      };
    }

    await assertContentFileReferences(c, definition, patch, tx, {
      existing: async () => ({
        ...projectRow(current),
        ...(await store?.load(id, tx, galleryFieldNames)),
      }),
      itemId: id,
    });

    if (changedPaths.length > 0) {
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
    }

    // What the timeline under a thread's root shows: read before the write.
    const tagsBefore =
      collections.fields.includes(CONTENT_TAGS_KEY) &&
      isContentThreadRoot(c, definition.id)
        ? (await store?.load(id, tx, [CONTENT_TAGS_KEY]))?.[CONTENT_TAGS_KEY]
        : undefined;
    if (collections.fields.length) await collections.apply();

    // A collection change alone is an edit too, so `updatedAt` moves.
    const [row] = await tx
      .update(table)
      .set(
        changedPaths.length > 0
          ? changedPathsToColumns(fields, patch, changedPaths)
          : { updatedAt: new Date() },
      )
      .where(eq(primaryCursor, id))
      .returning(ownSelection());
    await withdrawAttributions(tx, id, { changed: changedPaths, row });
    await revokeFileBindings(tx, id, { changed: changedPaths, row });

    await recordContentUpdateActivity(c, tx, definition, {
      after: row,
      before: current,
      changedFields,
      itemId: id,
      ...(tagsBefore === undefined
        ? {}
        : { tagsAfter: patch[CONTENT_TAGS_KEY], tagsBefore }),
    });

    await audit(tx, {
      action: "updated",
      changedFields,
      changes: auditing
        ? contentAuditChanges(definition, {
            after: projectRow(row),
            before: projectRow(current),
            changedFields: changedPaths,
          })
        : null,
      itemId: id,
      row,
    });

    return {
      changedFields: changedFields as ContentChangedPath<TDefinition>[],
      row: toRow(row),
    };
  };

  const duplicationMethods: ContentDuplicationMethods<TDefinition> = {
    duplicate: async (sourceId, options = {}) => {
      const translationModel = translation?.model;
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
              table,
              translation:
                translation && translationModel
                  ? {
                      columns: translation.columns,
                      model:
                        translationModel as unknown as () => ContentDuplicateTranslationSource,
                      table: translation.table,
                    }
                  : undefined,
            },
            sourceId,
            options,
            {
              base: async (values, tx, held) =>
                await service.create(
                  values as ContentCreateInput<TDefinition>,
                  { [CONTENT_HELD_FILES]: held, tx },
                ),
              idOf: row =>
                requireContentId(
                  definition.idStrategy,
                  (row as { id: unknown }).id,
                  contentTypeId,
                ),
              translation: async (itemId, locale, values, tx, held) => {
                if (!translationModel) {
                  throw new ContentEngineError(
                    "Duplicating a translation needs the translation model.",
                    { contentTypeId },
                  );
                }

                return await translationModel().create(
                  itemId as ContentIdOf<TDefinition>,
                  locale,
                  values as ContentLocalizedValues<TDefinition>,
                  { [CONTENT_HELD_FILES]: held, tx },
                );
              },
            },
          ),
      );

      return result
        ? {
            row: result.base,
            skippedLocales: result.skippedLocales,
            sourceId,
            translations: result.translations,
          }
        : null;
    },
  };

  // `TDefinition["publication"]["enabled"]` is still a type parameter here, so
  // TypeScript cannot pick the branch; the runtime flag and the conditional
  // type read the same value.
  return {
    ...service,
    ...(publication ? publicationMethods : {}),
    ...(definition.duplication.enabled ? duplicationMethods : {}),
    ...(definition.visibility.enabled ? hideableMethods : {}),
  } as ContentService<TDefinition>;
};
