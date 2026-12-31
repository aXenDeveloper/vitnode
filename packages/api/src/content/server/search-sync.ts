import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { QueueModel } from "../../models/queue";
import type { ContentSearchDependentsPayload } from "../../modules/content/tasks/content-search-dependents.task";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { RegisteredContentModel } from "./model";
import type { ContentSearchContext } from "./search-document";

import { core_search_index } from "../../database/search";
import { describeError } from "../../lib/error-details";
import {
  SearchDocumentsRejectedError,
  searchItemIdFromKey,
} from "../../models/search";
import { contentSearchDependentsQueueTask } from "../../modules/content/tasks/content-search-dependents.task";
import { contentContainerFieldOf } from "../containers/association";
import { parseContentId } from "../ids";
import { partitionContentFields } from "../localization";
import { contentColumnsToValues, contentStorageColumns } from "../paths";
import {
  contentSearchContextSource,
  contentSearchDocumentId,
  contentSearchIndexedCollections,
  contentSearchIndexedPaths,
} from "../search";
import { listContentLanguages } from "./language-resolver";
import { contentLocaleRouting } from "./locale-routing";
import { contentDefinitionOf, findContentModel } from "./model";
import {
  contentSearchDocument,
  contentTranslationSearchDocument,
} from "./search-document";
import { createContentSearchIndexer } from "./search-indexer";
import {
  contentSearchContextKey,
  loadContentSearchContexts,
  loadRelatedSearchContext,
  toContainerSearchContext,
  toRelatedSearchContext,
} from "./search-related";

/** Which mutation just returned. Not an event name: nothing is emitted here. */
export type ContentSearchOperation =
  | "create"
  | "delete"
  | "hide"
  | "publish"
  | "restore"
  | "unhide"
  | "unpublish"
  | "update";

const isReachabilityOperation = (operation: ContentSearchOperation): boolean =>
  operation === "publish" ||
  operation === "unpublish" ||
  operation === "hide" ||
  operation === "unhide";

/** What {@link syncContentSearch} needs to know about one committed write. */
export interface ContentSearchSyncInput {
  /** The record's advanced collection values, when the search document includes any. */
  advanced?: Record<string, unknown>;

  /** `publish`, `unpublish`, `hide` and `unhide` only: `false` when nothing moved. */
  changed?: boolean;
  /**
   * `update` and `restore` only. A write that touched no indexed field changes
   * no document.
   */
  changedFields?: readonly string[];
  operation: ContentSearchOperation;

  pluginId?: string;
  /** The full row the mutation returned, including `status` and `publishedAt`. */
  row: object;
}

/** What the sync did to the record's search document. */
export interface ContentSearchSyncOutcome {
  action: "delete" | "skip" | "upsert";
  /** `"example.article:7"` - for logs and diagnostics, never a storage key. */
  documentId: string;
  /** Set when the search engine threw. The mutation itself still succeeded. */
  error?: Error;
}

/**
 * The fields that decide which access scopes a record is filed in: its
 * container and its `access.from` relation. A change to one has to re-stamp
 * the record's search document, and its dependents', even when nothing
 * visible in them moved.
 */
const accessFieldsOf = (definition: AnyContentTypeDefinition): string[] =>
  [definition.access?.from, contentContainerFieldOf(definition)?.name].filter(
    (name): name is string => typeof name === "string",
  );

/** Whether an update or restore moved something the search document holds. */
const touchesSearchDocument = (
  definition: AnyContentTypeDefinition,
  changedFields: readonly string[] = [],
): boolean => {
  const indexed = contentSearchIndexedPaths(definition);
  const access = new Set(accessFieldsOf(definition));

  return changedFields.some(
    name =>
      indexed.has(name) ||
      access.has(name) ||
      // A record's tags are projected into its document for the tag filter.
      (name === "tags" && definition.tags.enabled),
  );
};

/** What the row is, and what the index therefore has to hold. */
const decide = (
  definition: AnyContentTypeDefinition,
  { changed, changedFields, operation }: ContentSearchSyncInput,
): "delete" | "skip" | "upsert" => {
  if (operation === "delete") return "delete";

  // An idempotent transition would rewrite the document byte for byte.
  if (isReachabilityOperation(operation)) {
    return changed === true ? "upsert" : "skip";
  }

  if (operation === "create") return "upsert";

  // `update` and `restore` cannot change `status`, so there is nothing to write
  // unless a field the document is built from moved. The exposed slug is one of
  // them.
  return touchesSearchDocument(definition, changedFields) ? "upsert" : "skip";
};

/**
 * Brings one record's search document in line with a committed write on a
 * non-localized content type: deletes it on `delete`, writes it on `create`,
 * on a publication or visibility change that moved something, and on an
 * update or restore that changed an indexed field, and otherwise skips. A row
 * the document builder rejects has its document removed. Skips everything
 * for a type without `search`.
 *
 * Search-engine errors are logged and returned on `error`, never thrown,
 * because the write itself has already committed. Loading the related context
 * reads the database, and that read can still throw. The effects helpers call
 * it for you; call it directly only from a custom write path that does not
 * use them.
 */
export const syncContentSearch = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  input: ContentSearchSyncInput,
): Promise<ContentSearchSyncOutcome> => {
  const values = input.row as Record<string, unknown>;
  const itemId = parseContentId(definition.idStrategy, values.id);
  const documentId = contentSearchDocumentId(definition, itemId ?? 0);

  if (!definition.search.enabled || itemId === null) {
    return { action: "skip", documentId };
  }

  const decided = decide(definition, input);
  if (decided === "skip") return { action: decided, documentId };

  // A row the mapper will not build, like one with a blank title, has its
  // document removed rather than left with stale text.
  const contextKey = contentSearchContextKey(definition, values);
  const context =
    decided === "upsert" && contextKey !== null
      ? (await loadContentSearchContexts(c, definition, [values])).get(
          contextKey,
        )
      : undefined;
  const document =
    decided === "upsert"
      ? contentSearchDocument(
          definition,
          { ...input.row, ...input.advanced },
          {
            context,
            pluginId: input.pluginId,
            routing: contentLocaleRouting(c),
          },
        )
      : null;
  const action = decided === "upsert" && !document ? "delete" : decided;

  return await write(c, definition, {
    action,
    documentId,
    input,
    itemId,
    run: async () => {
      if (document) await c.get("search").index(document);
      else await c.get("search").delete(definition.id, itemId);
      await syncContentSearchDependents(c, definition, {
        documentId,
        input,
        itemId,
      });
    },
  });
};

const CONTENT_SEARCH_DEPENDENT_PAGE_SIZE = 200;

/** Deletes in flight at once, so a page of them cannot drain the pool. */
const CONTENT_SEARCH_DELETE_CONCURRENCY = 10;

const dependentSyncOf = (
  definition: AnyContentTypeDefinition,
  { changed, changedFields, operation }: ContentSearchSyncInput,
): "delete" | "skip" | "upsert" => {
  if (operation === "delete") return "delete";
  if (operation === "create") return "skip";
  if (isReachabilityOperation(operation)) {
    return changed === true ? "upsert" : "skip";
  }

  const linked = new Set([
    definition.search.titleField,
    definition.publicApi.slugField,
    ...accessFieldsOf(definition),
  ]);

  return (changedFields ?? []).some(name => linked.has(name))
    ? "upsert"
    : "skip";
};

const reindexContentSearchDependent = async (
  c: Context,
  { model, pluginId }: RegisteredContentModel,
  {
    after: start,
    context,
    defer,
    field,
    value,
  }: {
    after?: ContentId;
    context: ContentSearchContext;
    /**
     * Hands the rest to the queue once the first page is written. Without it the
     * whole relation is walked here.
     */
    defer?: (after: ContentId) => Promise<void>;
    field: string;
    value: ContentId;
  },
): Promise<void> => {
  const dependent = contentDefinitionOf(model);
  const indexer = createContentSearchIndexer(model, { pluginId });
  let after = start;
  let rejected: SearchDocumentsRejectedError | undefined;

  for (;;) {
    const page = await indexer.loadByRelation(c, {
      after,
      context,
      field,
      limit: CONTENT_SEARCH_DEPENDENT_PAGE_SIZE,
      value,
    });

    if (page.documents.length > 0) {
      try {
        await c.get("search").bulkIndex(page.documents);
      } catch (error) {
        // The other pages are still written; the failure is reported after.
        if (!(error instanceof SearchDocumentsRejectedError)) throw error;
        rejected ??= error;
      }
    }
    for (
      let index = 0;
      index < page.unindexed.length;
      index += CONTENT_SEARCH_DELETE_CONCURRENCY
    ) {
      await Promise.all(
        page.unindexed
          .slice(index, index + CONTENT_SEARCH_DELETE_CONCURRENCY)
          .map(async id => await c.get("search").delete(dependent.id, id)),
      );
    }

    const read = page.documents.length + page.unindexed.length;
    if (page.lastId === null || read < CONTENT_SEARCH_DEPENDENT_PAGE_SIZE) {
      if (rejected) throw rejected;

      return;
    }
    after = page.lastId;

    if (defer) {
      await defer(after);
      if (rejected) throw rejected;

      return;
    }
  }
};

/**
 * The queue's half of a dependent reindex: the pages after the one the write's
 * own request wrote. The record is read back, so a title edited again before
 * the queue drains is indexed as it is now.
 */
export const runContentSearchDependentsTask = async (
  c: Context,
  payload: ContentSearchDependentsPayload,
): Promise<void> => {
  const models = c.get("core")?.contentModels ?? [];
  const parent = findContentModel(models, payload.contentTypeId);
  const dependent = findContentModel(models, payload.dependentTypeId);
  // A plugin removed since the write: nothing left to index, or to index with.
  if (!parent || !dependent) return;

  const definition = contentDefinitionOf(parent.model);
  const itemId = parseContentId(definition.idStrategy, payload.itemId);
  const after = parseContentId(
    contentDefinitionOf(dependent.model).idStrategy,
    payload.after,
  );
  if (itemId === null || after === null) return;

  // Deleted since: its delete already removed every dependent's document.
  const row = await parent.model.service(c).findById(itemId);
  if (!row) return;

  await reindexContentSearchDependent(c, dependent, {
    after,
    context:
      (await loadRelatedSearchContext(c, definition, itemId)) ??
      toRelatedSearchContext(definition, row, contentLocaleRouting(c)),
    field: payload.field,
    value: itemId,
  });
};

const syncContentSearchDependents = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  {
    documentId,
    input,
    itemId,
  }: { documentId: string; input: ContentSearchSyncInput; itemId: ContentId },
): Promise<void> => {
  const sync = dependentSyncOf(definition, input);
  if (sync === "skip") return;

  const dependents = (c.get("core")?.contentModels ?? []).flatMap(entry => {
    const source = contentSearchContextSource(contentDefinitionOf(entry.model));

    return source?.kind === "relation" && source.target.id === definition.id
      ? [{ entry, field: source.field }]
      : [];
  });
  if (dependents.length === 0) return;

  await write(c, definition, {
    action: sync,
    documentId,
    input,
    itemId,
    run: async () => {
      const context =
        sync === "delete"
          ? undefined
          : ((await loadRelatedSearchContext(c, definition, itemId)) ??
            toRelatedSearchContext(
              definition,
              input.row,
              contentLocaleRouting(c),
            ));

      for (const { entry, field } of dependents) {
        const dependent = contentDefinitionOf(entry.model);

        if (sync === "delete") {
          if (typeof itemId === "number") {
            await c.get("search").deleteByContainer({
              containerId: itemId,
              containerType: definition.id,
              itemType: dependent.id,
            });
          }
          continue;
        }
        if (!context) continue;

        // Absent outside a full request, which keeps the whole walk inline.
        const queue: QueueModel | undefined = c.get("queue");

        // The first page inline, so a record with a handful of comments is
        // consistent when the edit returns; the queue takes the rest.
        await reindexContentSearchDependent(c, entry, {
          context,
          ...(queue
            ? {
                defer: async after => {
                  await queue.dispatch(contentSearchDependentsQueueTask, {
                    after,
                    contentTypeId: definition.id,
                    dependentTypeId: dependent.id,
                    field,
                    itemId,
                  });
                },
              }
            : {}),
          field,
          value: itemId,
        });
      }
    },
  });
};

export const syncContentSearchContainerDependents = async (
  c: Context,
  {
    container,
    containerType,
  }: {
    container: { id: number; name: string; slug: string };
    containerType: string;
  },
): Promise<void> => {
  for (const entry of c.get("core")?.contentModels ?? []) {
    const definition = contentDefinitionOf(entry.model);
    const source = contentSearchContextSource(definition);
    if (
      source?.kind !== "container" ||
      source.containerType !== containerType
    ) {
      continue;
    }

    // Each re-indexes every record of a type filed here: one type at a time.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await write(c, definition, {
      action: "upsert",
      documentId: `${containerType}:${container.id}`,
      input: { operation: "update", pluginId: entry.pluginId },
      itemId: container.id,
      run: async () => {
        await reindexContentSearchDependent(c, entry, {
          context: toContainerSearchContext(
            source,
            container,
            contentLocaleRouting(c),
          ),
          field: source.field,
          value: container.id,
        });
      },
    });
  }
};

/** {@link ContentSearchSyncInput} for a localized content type. */
export interface ContentLocalizedSearchSyncInput {
  /**
   * The record's shared advanced collections, when the content type indexes
   * one. A localized document is built from the base row, these and one
   * translation, and every path that builds one has to supply all three. Passed
   * in because this function is model-free. The same values feed every locale's
   * document.
   */
  advanced?: Record<string, unknown>;
  /**
   * `publish` / `unpublish` only: `false` when nothing moved, which means the
   * index already agrees.
   */
  changed?: boolean;
  /**
   * `update` and `restore` only. A write that touched no indexed field changes
   * no document, in any language.
   */
  changedFields?: readonly string[];
  /**
   * One locale, for a mutation that touched one translation. Omitted for a
   * mutation of the record, which changes every language's document. On
   * `delete` it decides between one document and all of them.
   */
  locale?: string;
  operation: ContentSearchOperation;
  pluginId?: string;
  /** The base row the mutation returned, including `status` and `publishedAt`. */
  row: object;
}

/** One translation, as the document builder needs it. */
interface TranslationRecord {
  languageId: number;
  values: Record<string, unknown>;
}

const readTranslations = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
  languageId?: number,
): Promise<TranslationRecord[]> => {
  const columns: null | Record<string, PgColumn> = model.translationColumns;
  const table: null | PgTable = model.translationTable;
  if (!columns || !table) return [];

  const { localizedFields } = partitionContentFields(
    contentDefinitionOf(model).fields,
  );
  // Flattened to select a localized group's leaf columns, and folded back below
  // into the nested shape the document builder reads.
  const storage = contentStorageColumns(localizedFields);

  const rows = await c
    .get("db")
    .select({
      languageId: columns.languageId,
      publishedAt: columns.publishedAt,
      status: columns.status,
      updatedAt: columns.updatedAt,
      ...Object.fromEntries(
        Object.keys(storage).map(name => [name, columns[name]]),
      ),
    })
    .from(table)
    .where(
      and(
        eq(columns.itemId, itemId),
        languageId === undefined
          ? undefined
          : eq(columns.languageId, languageId),
      ),
    );

  return rows.map(row => ({
    languageId: row.languageId as number,
    values: { ...row, ...contentColumnsToValues(localizedFields, row) },
  }));
};

/**
 * Brings the search index in line with one mutation of a localized record: one
 * document per translation. Omitting `locale` on a translation mutation would
 * rewrite every other language's document for nothing.
 *
 * A draft translation, or one whose record is a draft, stays in the index as a
 * private document. One that cannot be indexed - a blank title - has its
 * document deleted for that language only.
 *
 * Call it only after the write has returned, never inside the transaction. A
 * failing search engine never turns a successful write into a failed one.
 */
export const syncContentLocalizedSearch = async (
  c: Context,
  model: AnyContentModel,
  input: ContentLocalizedSearchSyncInput,
): Promise<ContentSearchSyncOutcome[]> => {
  const definition = contentDefinitionOf(model);
  const values = input.row as Record<string, unknown>;
  const itemId = parseContentId(definition.idStrategy, values.id);

  if (
    !definition.search.enabled ||
    !definition.localization.enabled ||
    itemId === null
  ) {
    return [];
  }

  const syncDependents = async () => {
    await syncContentSearchDependents(c, definition, {
      documentId: contentSearchDocumentId(definition, itemId),
      input,
      itemId,
    });
  };

  // A delete never enumerates translations: the row it would read is gone. With
  // a `locale`, one translation was deleted and only its document goes; without
  // one, the record was and every document does. Mixing them up would empty the
  // other languages out of the index until the next rebuild.
  if (input.operation === "delete") {
    const locale = input.locale?.trim();
    const scoped = locale === undefined || locale === "" ? undefined : locale;

    return [
      await write(c, definition, {
        documentId: contentSearchDocumentId(definition, itemId, scoped),
        run: async () => {
          await c.get("search").delete(definition.id, itemId, scoped);
          if (scoped === undefined) await syncDependents();
        },
        action: "delete",
        input,
        itemId,
      }),
    ];
  }

  // An idempotent transition would rewrite every document unchanged.
  if (isReachabilityOperation(input.operation) && input.changed !== true) {
    return [];
  }

  // `status` is not a declared field, so a publish never reaches this.
  if (
    (input.operation === "update" || input.operation === "restore") &&
    !touchesSearchDocument(definition, input.changedFields)
  ) {
    return [];
  }

  const languages = await listContentLanguages(c);
  const localeOf = new Map(
    languages.map(language => [language.id, language.locale]),
  );

  const wanted = input.locale?.trim().toLowerCase();
  const languageId =
    wanted === undefined
      ? undefined
      : languages.find(language => language.locale.toLowerCase() === wanted)
          ?.id;
  const translations =
    wanted !== undefined && languageId === undefined
      ? []
      : await readTranslations(c, model, itemId, languageId);

  const planned = translations.flatMap(translation => {
    const locale = localeOf.get(translation.languageId);
    // A translation whose language row is deleted has no locale to index under.
    // A rebuild removes its unreachable document.
    if (locale === undefined) return [];
    if (wanted !== undefined && locale.toLowerCase() !== wanted) return [];

    const document = contentTranslationSearchDocument(
      definition,
      {
        // The row and its shared collections: without them, editing one
        // localized leaf would drop the FAQ out of every document.
        base: { ...input.row, ...input.advanced },
        locale,
        translation: translation.values,
      },
      { pluginId: input.pluginId, routing: contentLocaleRouting(c) },
    );

    return [{ document, locale }];
  });

  const documents = planned.flatMap(({ document }) =>
    document ? [document] : [],
  );
  // One write for every language, except for a record that hangs off another
  // one: `index` notices a new comment and credits its parent.
  const batch =
    documents.length > 1 &&
    contentSearchContextSource(definition)?.kind !== "relation"
      ? await write(c, definition, {
          action: "upsert",
          documentId: contentSearchDocumentId(definition, itemId),
          input,
          itemId,
          run: async () => {
            await c.get("search").bulkIndex(documents);
          },
        })
      : null;

  const outcomes: ContentSearchSyncOutcome[] = [];

  for (const { document, locale } of planned) {
    const documentId = contentSearchDocumentId(definition, itemId, locale);

    if (document && batch) {
      outcomes.push({
        action: "upsert",
        documentId,
        ...(batch.error ? { error: batch.error } : {}),
      });
      continue;
    }

    outcomes.push(
      // One language after another: `index` may credit the record's parent.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await write(c, definition, {
        action: document ? "upsert" : "delete",
        documentId,
        input,
        itemId,
        run: async () => {
          if (document) {
            await c.get("search").index(document);

            return;
          }

          // Scoped to this language: the other documents stay where they are.
          await c.get("search").delete(definition.id, itemId, locale);
        },
      }),
    );
  }

  const access = new Set(accessFieldsOf(definition));
  if (
    (input.operation === "update" || input.operation === "restore") &&
    (input.changedFields ?? []).some(name => access.has(name))
  ) {
    await refreshContentSearchDependentAccess(c, definition, itemId);
  }
  await syncDependents();

  return outcomes;
};

/**
 * Syncs a written record's search documents: one per language when its type is
 * localized, the single one otherwise.
 */
export const syncContentRecordSearch = async (
  c: Context,
  model: AnyContentModel,
  input: Omit<ContentSearchSyncInput, "advanced">,
): Promise<void> => {
  const definition = contentDefinitionOf(model);
  if (!definition.search.enabled) return;

  const itemId = parseContentId(
    definition.idStrategy,
    (input.row as Record<string, unknown>).id,
  );
  const advanced =
    itemId === null
      ? undefined
      : await contentSearchAdvancedValues(c, model, itemId);

  if (definition.localization.enabled) {
    await syncContentLocalizedSearch(c, model, { ...input, advanced });
  } else {
    await syncContentSearch(c, definition, { ...input, advanced });
  }
};

/**
 * Re-stamps the access scopes of every document indexed under one record - a
 * blog article's comments after its categories changed. Reads the index for
 * them rather than every dependent table, and never throws: a failure is
 * logged, the search-time check against the content tables still holds, and
 * the reconciliation job catches up.
 */
export const refreshContentSearchDependentAccess = async (
  c: Context,
  definition: Pick<AnyContentTypeDefinition, "id">,
  itemId: ContentId,
): Promise<void> => {
  if (typeof itemId !== "number") return;

  try {
    const rows = await c
      .get("db")
      .selectDistinct({
        itemId: core_search_index.itemId,
        itemType: core_search_index.itemType,
      })
      .from(core_search_index)
      .where(
        and(
          eq(core_search_index.containerType, definition.id),
          eq(core_search_index.containerId, itemId),
        ),
      );
    const contentTypes = c.get("core")?.contentTypes ?? [];
    await c.get("search").refreshAccessScopes(
      rows.map(row => ({
        itemId: searchItemIdFromKey(contentTypes, row.itemType, row.itemId),
        itemType: row.itemType,
      })),
    );
  } catch (error) {
    const message = `[content-search] ${definition.id} ${String(itemId)}: dependent access scopes could not be refreshed (${describeError(error)}). The reconciliation job will retry.`;

    try {
      await c.get("log").error(message);
    } catch {
      // oxlint-disable-next-line no-console
      console.error(`[VitNode] ${message}`);
    }
  }
};

/**
 * The shared collections a search document needs, or `undefined`. The one place
 * that decides it, so the live, translation and base editorial paths write the
 * same document. Loads only the indexed collections, and queries nothing when
 * there are none.
 */
export const contentSearchAdvancedValues = async (
  c: Context,
  model: AnyContentModel,
  itemId: ContentId,
): Promise<Record<string, unknown> | undefined> => {
  const wanted = contentSearchIndexedCollections(contentDefinitionOf(model));
  if (wanted.length === 0) return undefined;

  return await model.service(c).advancedFields(itemId, wanted);
};

/**
 * Runs one index write and turns a failure into an outcome rather than a throw,
 * as `syncContentSearch` does for the non-localized case.
 */
const write = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  {
    action,
    documentId,
    input,
    itemId,
    run,
  }: {
    action: "delete" | "upsert";
    documentId: string;
    input: { operation: ContentSearchOperation; pluginId?: string };
    itemId: ContentId;
    run: () => Promise<void>;
  },
): Promise<ContentSearchSyncOutcome> => {
  try {
    await run();

    return { action, documentId };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));

    const message = `[content-search] ${JSON.stringify({
      action,
      contentTypeId: definition.id,
      documentId,
      error: error.message,
      itemId,
      itemType: definition.id,
      operation: input.operation,
      pluginId: input.pluginId,
    })}`;

    try {
      await c.get("log").error(message);
    } catch {
      // oxlint-disable-next-line no-console
      console.error(
        `[VitNode] Failed to log content search failure: ${message}`,
      );
    }

    return { action, documentId, error };
  }
};
