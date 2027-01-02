import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type { SearchDocument } from "../../models/search";
import type { ContentHistoricalMaintenancePayload } from "../../modules/content/tasks/content-historical-maintenance.task";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type {
  ContentHistoricalMaintenance,
  ContentHistoricalWork,
} from "./historical-effects";
import type { RegisteredContentModel } from "./model";
import type { ContentDatabase } from "./service";

import { core_queue } from "../../database/queue";
import { core_search_index } from "../../database/search";
import { findCacheStore } from "../../lib/cache";
import { describeError } from "../../lib/error-details";
import { QueueDeferError } from "../../lib/queue";
import { hasNoRequest } from "../../lib/request-scope";
import { runWithConcurrency } from "../../lib/run-with-concurrency";
import { SearchDocumentsRejectedError } from "../../models/search";
import {
  CONTENT_HISTORICAL_MAINTENANCE_BATCH,
  contentHistoricalMaintenanceQueueTask,
} from "../../modules/content/tasks/content-historical-maintenance.task";
import { isSearchRebuildQueued } from "../../modules/search/tasks/rebuild-index.task";
import { pageCacheRuntime } from "../../page-cache/store.server";
import { findContentAccessFamily } from "../access/server/families";
import { expireContentAccessFamily } from "../access/server/invalidate";
import { contentIdKey, parseContentId } from "../ids";
import { logContentFailure } from "./effects-log";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentPublicStateOf, expireContentReads } from "./page-cache";
import { dispatchContentRevalidation } from "./revalidate-bridge";
import { createContentSearchIndexer } from "./search-indexer";

/**
 * Why one operation isn't completed.
 *
 * - `targetUnknown`: no installed plugin registers the content type or the
 *   collection, the id isn't one of its ids, or the type is localized.
 * - `searchFailed`: the database or the search engine threw.
 * - `documentRejected`: the search engine refused this record's document.
 * - `rebuildActive`: a search rebuild that clears this collection is waiting
 *   or running. Try again when it has ended.
 * - `recordChanging`: the record changed each time it was indexed.
 * - `documentMissing`: the search table doesn't hold what was just written.
 * - `pluginFailed`: a plugin's `contentMaintenance` threw.
 * - `cacheFailed`: a cache couldn't be written, or the records couldn't be
 *   read.
 * - `originFailed`: one of `content.revalidateOrigins` didn't accept the
 *   request, or wasn't asked after another request failed.
 * - `cacheUnreachable`: this script doesn't share the running app's caches, so
 *   it can't expire them. Use `dispatchContentHistoricalMaintenance`.
 */
export type ContentHistoricalMaintenanceCode =
  | "cacheFailed"
  | "cacheUnreachable"
  | "documentMissing"
  | "documentRejected"
  | "originFailed"
  | "pluginFailed"
  | "rebuildActive"
  | "recordChanging"
  | "searchFailed"
  | "targetUnknown";

const UNRESOLVED: ReadonlySet<ContentHistoricalMaintenanceCode> = new Set([
  "cacheUnreachable",
  "documentMissing",
  "rebuildActive",
  "recordChanging",
]);

/** How one operation of one record ended. Holds ids and codes only. */
export interface ContentHistoricalMaintenanceResult {
  /** `null` when completed. The error itself is in the log. */
  code: ContentHistoricalMaintenanceCode | null;
  contentTypeId: string;
  itemId: string;
  /**
   * `completed`: done and checked. `failed`: tried, and something refused it.
   * `unresolved`: nothing refused it, but it can't be called done. Repeat the
   * last two; repeating a completed one does no harm.
   */
  status: "completed" | "failed" | "unresolved";
  work: ContentHistoricalWork;
}

/**
 * How a plugin refreshes data it derives from content records, for records
 * that an import wrote without events. Register it with
 * `buildApiPlugin({ contentMaintenance })`.
 */
export interface ContentMaintenanceHandler {
  /** The content types whose records the data is derived from. */
  contentTypeIds: readonly string[];
  /** Shown in the log when it fails. */
  name: string;
  /**
   * Recomputes or expires the data from what the database holds now. It may
   * run more than once for a record, and the record may be hidden or gone.
   * Throw when it didn't work: returning counts as done.
   */
  refresh: (
    c: Context,
    records: { contentTypeId: string; itemIds: readonly string[] },
  ) => Promise<void>;
}

export interface RegisteredContentMaintenance extends ContentMaintenanceHandler {
  pluginId: string;
}

/** The first reason each record isn't done, by its id as text. */
type Problems = Map<string, ContentHistoricalMaintenanceCode>;

/** How often a record that keeps changing is indexed again. */
const SEARCH_PASSES = 3;
const DOCUMENT_CONCURRENCY = 10;
const ORIGIN_CONCURRENCY = 4;

const logFailure = async (
  c: Context,
  contentTypeId: string,
  what: string,
  error: unknown,
): Promise<void> => {
  await logContentFailure(
    c,
    `[content-maintenance] ${contentTypeId}: ${what} (${describeError(error)}).`,
  );
};

const problemsOf = (
  ids: readonly ContentId[],
  code: ContentHistoricalMaintenanceCode,
): Problems => new Map(ids.map(id => [contentIdKey(id), code]));

const byRecord = (
  documents: readonly SearchDocument[],
): Map<string, SearchDocument> =>
  new Map(documents.map(document => [contentIdKey(document.itemId), document]));

/** Which of `ids` the engine refused. Anything else it throws passes through. */
const writeDocuments = async (
  c: Context,
  contentTypeId: string,
  ids: readonly ContentId[],
  documents: ReadonlyMap<string, SearchDocument>,
): Promise<string[]> => {
  const search = c.get("search");
  const present = ids.flatMap(id => documents.get(contentIdKey(id)) ?? []);
  const refused: string[] = [];

  // Not `index`, which counts a new comment as activity in its topic.
  const write = async (
    batch: SearchDocument[],
  ): Promise<null | SearchDocumentsRejectedError> => {
    try {
      await search.bulkIndex(batch);

      return null;
    } catch (error) {
      if (!(error instanceof SearchDocumentsRejectedError)) throw error;

      return error;
    }
  };
  if (present.length > 0 && (await write(present))) {
    // The engine doesn't say which ones, so ask for each.
    await runWithConcurrency(
      present,
      DOCUMENT_CONCURRENCY,
      async document => {
        const rejection = await write([document]);
        if (!rejection) return;
        const key = contentIdKey(document.itemId);
        refused.push(key);
        await logFailure(c, contentTypeId, `${key} was not indexed`, rejection);
      },
      "stop-on-error",
    );
  }

  await runWithConcurrency(
    ids.filter(id => !documents.has(contentIdKey(id))),
    DOCUMENT_CONCURRENCY,
    async id => {
      await search.delete(contentTypeId, id);
    },
    "stop-on-error",
  );

  return refused;
};

/**
 * Writes the documents of `ids` as the records are now, without clearing
 * anything, and checks the result.
 *
 * An edit that commits while this runs may index its newer version first and
 * then be overwritten. So each record is read again after the write, and
 * written again if it changed: an edit that commits after that last read
 * indexes itself after this write.
 */
const indexRecords = async (
  c: Context,
  { model, pluginId }: RegisteredContentModel,
  ids: readonly ContentId[],
): Promise<Problems> => {
  const definition = contentDefinitionOf(model);
  if (!definition.search.enabled) return new Map();
  if (await isSearchRebuildQueued(c, definition.id)) {
    return problemsOf(ids, "rebuildActive");
  }

  const indexer = createContentSearchIndexer(model, { pluginId });
  const written = new Map<string, SearchDocument | undefined>();
  const refused = new Set<string>();
  let pending = [...ids];
  let documents = byRecord(await indexer.loadByIds(c, pending));

  for (let pass = 0; pass < SEARCH_PASSES && pending.length > 0; pass++) {
    for (const id of pending) {
      refused.delete(contentIdKey(id));
      written.set(contentIdKey(id), documents.get(contentIdKey(id)));
    }
    for (const key of await writeDocuments(
      c,
      definition.id,
      pending,
      documents,
    )) {
      refused.add(key);
    }

    const current = byRecord(await indexer.loadByIds(c, pending));
    const before = documents;
    pending = pending.filter(
      id =>
        JSON.stringify(current.get(contentIdKey(id))) !==
        JSON.stringify(before.get(contentIdKey(id))),
    );
    documents = current;
  }

  // One that started meanwhile clears these documents and may still fail.
  if (await isSearchRebuildQueued(c, definition.id)) {
    return problemsOf(ids, "rebuildActive");
  }

  const rows = await c
    .get("db")
    .select({
      isHidden: core_search_index.isHidden,
      isPublic: core_search_index.isPublic,
      itemId: core_search_index.itemId,
    })
    .from(core_search_index)
    .where(
      and(
        eq(core_search_index.itemType, definition.id),
        inArray(core_search_index.itemId, [...written.keys()]),
      ),
    );
  const stored = new Map(rows.map(row => [row.itemId, row]));

  const problems: Problems = new Map();
  for (const [key, document] of written) {
    const row = stored.get(key);
    const matches = document
      ? row?.isPublic === (document.isPublic ?? true) &&
        row.isHidden === (document.isHidden ?? false)
      : row === undefined;
    if (!matches) problems.set(key, "documentMissing");
  }
  for (const id of pending) problems.set(contentIdKey(id), "recordChanging");
  for (const key of refused) problems.set(key, "documentRejected");

  return problems;
};

interface PendingSearch {
  ids: Set<ContentId>;
  result: Promise<Problems>;
}

const waiting = new WeakMap<
  Context,
  Map<RegisteredContentModel, PendingSearch>
>();

/**
 * Combine small jobs picked up together by the same worker. Close a group
 * before the first database read. A later commit must never join an index
 * pass that may already have read the record. No rebuild status is cached.
 */
const scheduleSearch = async (
  c: Context,
  entry: RegisteredContentModel,
  ids: readonly ContentId[],
): Promise<Problems> => {
  const groups =
    waiting.get(c) ?? new Map<RegisteredContentModel, PendingSearch>();
  waiting.set(c, groups);
  const open = groups.get(entry);
  let result: Promise<Problems>;
  const limit = CONTENT_HISTORICAL_MAINTENANCE_BATCH;
  if (open && open.ids.size + ids.length <= limit) {
    for (const id of ids) open.ids.add(id);
    result = open.result;
  } else {
    const batch = new Set(ids);
    result = Promise.resolve().then(async () => {
      if (groups.get(entry)?.ids === batch) groups.delete(entry);

      return await indexRecords(c, entry, [...batch]);
    });
    groups.set(entry, { ids: batch, result });
  }

  const problems = await result;
  const own: Problems = new Map();
  for (const id of ids) {
    const key = contentIdKey(id);
    const code = problems.get(key);
    if (code) own.set(key, code);
  }

  return own;
};

/** What a public read of each record depends on now. A deleted one is absent. */
const loadPublicStates = async (
  c: Context,
  { model }: RegisteredContentModel,
  ids: readonly ContentId[],
): Promise<Map<string, { isPublic: boolean; slug: null | string }>> => {
  const definition = contentDefinitionOf(model);
  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const { slugField } = definition.publicApi;
  const names = [
    "id",
    ...(definition.publication.enabled ? ["status", "publishedAt"] : []),
    ...(definition.visibility.enabled ? ["hiddenAt"] : []),
    ...(definition.thread.enabled ? ["deletedAt"] : []),
    ...(definition.publicApi.enabled ? [slugField] : []),
  ];
  const rows: Record<string, unknown>[] = await c
    .get("db")
    .select(Object.fromEntries(names.map(name => [name, columns[name]])))
    .from(table)
    .where(inArray(columns.id, [...ids]));

  return new Map(
    rows.map(row => {
      const slug = row[slugField];

      return [
        contentIdKey(row.id as ContentId),
        {
          // Without `publication` nobody knows, which counts as public.
          isPublic:
            contentPublicStateOf(definition, null, row)?.isPublic !== false,
          slug: typeof slug === "string" && slug !== "" ? slug : null,
        },
      ];
    }),
  );
};

/** Whether what this process expires is what the running app serves from. */
const sharesAppCaches = async (c: Context): Promise<boolean> => {
  if (!hasNoRequest(c)) return true;

  return (
    pageCacheRuntime() !== undefined &&
    (await findCacheStore(c)?.status())?.configured === true
  );
};

const tellOrigins = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  ids: readonly ContentId[],
  states: ReadonlyMap<string, { isPublic: boolean; slug: null | string }>,
): Promise<Problems> => {
  if (
    !definition.publicApi.enabled ||
    !c.get("core").contentRevalidateOrigins?.length
  ) {
    return new Map();
  }

  const told = new Set<string>();
  let refused = false;
  await runWithConcurrency(ids, ORIGIN_CONCURRENCY, async id => {
    // An origin that is down stays down for the rest of the batch.
    if (refused) return;
    const key = contentIdKey(id);
    const state = states.get(key);
    const { attempted, delivered } = await dispatchContentRevalidation(c, {
      contentTypeId: definition.id,
      ...(definition.delivery.enabled
        ? {
            delivery: { sitemap: { contentChanged: true, indexChanged: true } },
          }
        : {}),
      id,
      isPublic: state?.isPublic ?? false,
      mode: "immediate",
      slugs: state?.slug ? [state.slug] : [],
      // It may have been read as public since the import, and hidden again.
      wasPublic: true,
    });
    if (delivered < attempted) refused = true;
    else told.add(key);
  });

  return problemsOf(
    ids.filter(id => !told.has(contentIdKey(id))),
    "originFailed",
  );
};

/**
 * Expires what was built without `ids`: first what plugins cached, then the
 * pages and public reads that show it, then the other origins, so nothing is
 * rendered again from an older layer.
 */
const refreshPublicReads = async (
  c: Context,
  entry: RegisteredContentModel,
  ids: readonly ContentId[],
): Promise<Problems> => {
  const definition = contentDefinitionOf(entry.model);
  const states = await loadPublicStates(c, entry, ids);
  const problems: Problems = new Map();
  const report = (found: Problems): void => {
    for (const [key, code] of found) {
      if (!problems.has(key)) problems.set(key, code);
    }
  };

  for (const handler of c.get("core").contentMaintenance ?? []) {
    if (!handler.contentTypeIds.includes(definition.id)) continue;
    try {
      // In the order the plugins are registered.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await handler.refresh(c, {
        contentTypeId: definition.id,
        itemIds: ids.map(contentIdKey),
      });
    } catch (error) {
      await logFailure(
        c,
        definition.id,
        `"${handler.name}" of ${handler.pluginId} failed`,
        error,
      );
      report(problemsOf(ids, "pluginFailed"));
    }
  }

  const isPublic = (id: ContentId): boolean =>
    states.get(contentIdKey(id))?.isPublic === true;
  // A record that is hidden or gone by now must not be served once more.
  for (const { group, mode } of [
    { group: ids.filter(isPublic), mode: "soft" as const },
    { group: ids.filter(id => !isPublic(id)), mode: "hard" as const },
  ]) {
    if (group.length === 0) continue;
    // Both expire the same lists, so the hard one has to come last.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const failure = await expireContentReads(c, definition, {
      ids: group,
      mode,
      reason: "historical maintenance",
    });
    if (failure) report(problemsOf(group, "cacheFailed"));
  }

  report(await tellOrigins(c, definition, ids, states));
  if (!(await sharesAppCaches(c))) report(problemsOf(ids, "cacheUnreachable"));

  return problems;
};

/**
 * Expires what a container collection or a scope family decides, once however
 * many of its scopes changed. `null` when it is done.
 */
const refreshAccess = async (
  c: Context,
  familyId: string,
): Promise<ContentHistoricalMaintenanceCode | null> => {
  const isCollection = c
    .get("core")
    .contentContainers.some(({ definition }) => definition.id === familyId);
  if (!isCollection && !findContentAccessFamily(c, familyId)) {
    return "targetUnknown";
  }

  try {
    await expireContentAccessFamily(
      c,
      { id: familyId, kind: isCollection ? "container" : "contentType" },
      { strict: true },
    );
  } catch (error) {
    await logFailure(c, familyId, "access failed", error);

    return "cacheFailed";
  }

  return (await sharesAppCaches(c)) ? null : "cacheUnreachable";
};

const operationKey = (
  contentTypeId: string,
  itemId: string,
  work: ContentHistoricalWork,
): string => JSON.stringify([contentTypeId, itemId, work]);

/**
 * Does the work that `createHistorical` left, now and in this process, and
 * says how each operation ended. Call it after the transaction committed.
 *
 * - `search` writes the documents of these records only, and checks that the
 *   search table holds them. It never clears a collection. An external engine
 *   is trusted when it accepts a write.
 * - `publicReads` runs the plugins' `contentMaintenance`, then expires cached
 *   pages, lists, sitemaps and API reads, here and at
 *   `content.revalidateOrigins`.
 * - `access` expires what a container collection or an access scope decides,
 *   here, once per collection.
 *
 * Every record is read again, so one that was edited, hidden or deleted since
 * is treated as it is now. It announces nothing. Repeat whatever isn't
 * `completed`; two calls for the same record at once are safe.
 *
 * In `withServerContext` it completes `publicReads` and `access` only when the
 * config has both `redis` and `pageCache`. Otherwise use
 * `dispatchContentHistoricalMaintenance`. Server-only.
 *
 * @returns One result per record and kind of work, without duplicates, in the
 * order of `items`. An operation that fails is reported, never thrown.
 *
 * @example
 * ```ts
 * const results = await runContentHistoricalMaintenance(c, pending);
 * const retry = results.filter(result => result.status !== "completed");
 * ```
 */
export const runContentHistoricalMaintenance = async (
  c: Context,
  items: readonly ContentHistoricalMaintenance[],
): Promise<ContentHistoricalMaintenanceResult[]> => {
  const wanted = new Map<
    string,
    { contentTypeId: string; itemId: string; work: ContentHistoricalWork }
  >();
  for (const { contentTypeId, itemId, work: kinds } of items) {
    for (const work of kinds) {
      wanted.set(operationKey(contentTypeId, itemId, work), {
        contentTypeId,
        itemId,
        work,
      });
    }
  }

  const problems: Problems = new Map();
  for (const group of Map.groupBy(wanted.values(), operation =>
    JSON.stringify([operation.contentTypeId, operation.work]),
  ).values()) {
    const { contentTypeId, work } = group[0];
    if (work === "access") {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const code = await refreshAccess(c, contentTypeId);
      if (code !== null) {
        for (const { itemId } of group) {
          problems.set(operationKey(contentTypeId, itemId, work), code);
        }
      }
      continue;
    }

    const entry = findContentModel(c.get("core").contentModels, contentTypeId);
    const definition = entry && contentDefinitionOf(entry.model);
    const ids: ContentId[] = [];
    for (const { itemId } of group) {
      const id =
        definition && !definition.localization.enabled
          ? parseContentId(definition.idStrategy, itemId)
          : null;
      if (id === null) {
        problems.set(
          operationKey(contentTypeId, itemId, work),
          "targetUnknown",
        );
      } else ids.push(id);
    }
    if (!entry) continue;

    for (
      let start = 0;
      start < ids.length;
      start += CONTENT_HISTORICAL_MAINTENANCE_BATCH
    ) {
      const batch = ids.slice(
        start,
        start + CONTENT_HISTORICAL_MAINTENANCE_BATCH,
      );
      const run = work === "search" ? scheduleSearch : refreshPublicReads;
      let found: Problems;
      try {
        // One batch at a time bounds what an import loads and expires at once.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        found = await run(c, entry, batch);
      } catch (error) {
        await logFailure(c, contentTypeId, `${work} failed`, error);
        found = problemsOf(
          batch,
          work === "search" ? "searchFailed" : "cacheFailed",
        );
      }
      for (const [itemId, code] of found) {
        problems.set(operationKey(contentTypeId, itemId, work), code);
      }
    }
  }

  return [...wanted].map(([key, operation]) => {
    const code = problems.get(key) ?? null;

    return {
      ...operation,
      code,
      status:
        code === null
          ? "completed"
          : UNRESOLVED.has(code)
            ? "unresolved"
            : "failed",
    };
  });
};

/** One stored task of {@link dispatchContentHistoricalMaintenance}. */
export interface ContentHistoricalMaintenanceDispatch {
  /** The records this task covers. */
  items: ContentHistoricalMaintenance[];
  /**
   * Stored, not done. Never deduplicated: an earlier task that is already
   * running may have read the database before your records were in it.
   */
  status: "accepted";
  /** Keep it with the records, and ask for it later. */
  taskId: number;
}

/**
 * Leaves the work of {@link runContentHistoricalMaintenance} to the running
 * app, which can reach its own caches. Pass the transaction that writes the
 * records, and store the task ids in that transaction too: then the records,
 * the work and your note of it are committed together or not at all.
 *
 * The app's queue worker runs each task after the commit, and repeats a failed
 * one up to 5 times. Ask how it went with
 * {@link contentHistoricalMaintenanceTasks}. Dispatching the same records
 * again is safe. Server-only.
 *
 * @returns One entry per 100 records. Empty when nothing is left to do.
 *
 * @example
 * ```ts
 * await c.get("db").transaction(async tx => {
 *   const { maintenance, row } = await topics.createHistorical(values, {
 *     actor: CONTENT_SYSTEM_ACTOR,
 *     state,
 *     tx,
 *   });
 *   const [task] = await dispatchContentHistoricalMaintenance(
 *     c,
 *     [maintenance],
 *     { tx },
 *   );
 *   await tx
 *     .insert(my_import_records)
 *     .values({ sourceId, targetId: row.id, taskId: task?.taskId ?? null });
 * });
 * ```
 */
export const dispatchContentHistoricalMaintenance = async (
  c: Context,
  items: readonly ContentHistoricalMaintenance[],
  { tx }: { tx?: ContentDatabase } = {},
): Promise<ContentHistoricalMaintenanceDispatch[]> => {
  const open = items.filter(item => item.work.length > 0);
  const dispatched: ContentHistoricalMaintenanceDispatch[] = [];

  for (
    let start = 0;
    start < open.length;
    start += CONTENT_HISTORICAL_MAINTENANCE_BATCH
  ) {
    const batch = open.slice(
      start,
      start + CONTENT_HISTORICAL_MAINTENANCE_BATCH,
    );
    // `tx` is one connection, and the tasks keep the order of `items`.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const { id } = await c.get("queue").dispatch(
      contentHistoricalMaintenanceQueueTask,
      { items: batch },
      // After the app's own tasks, so an import doesn't hold up its emails.
      { priority: -10, tx },
    );
    if (id === null) {
      throw new Error("The queue did not store the maintenance task.");
    }
    dispatched.push({ items: batch, status: "accepted", taskId: id });
  }

  return dispatched;
};

/** Where one task of {@link dispatchContentHistoricalMaintenance} stands. */
export interface ContentHistoricalMaintenanceTask {
  /** Which operations were left the last time it ran, with their codes. */
  error: null | string;
  /**
   * - `accepted`: waiting, running, or about to be repeated.
   * - `completed`: every operation of the task was.
   * - `failed`: it gave up. Dispatch the records again once the cause is fixed.
   * - `unresolved`: there is no such task. Finished tasks are deleted after
   *   `queue.retentionDays`, or from the AdminCP, so this proves nothing:
   *   dispatch the records again.
   */
  status: "accepted" | "completed" | "failed" | "unresolved";
  taskId: number;
}

/**
 * Reads how tasks of {@link dispatchContentHistoricalMaintenance} went, in the
 * order of `taskIds`. Store a `completed` when you see it: the queue forgets
 * finished tasks. Server-only.
 */
export const contentHistoricalMaintenanceTasks = async (
  c: Context,
  taskIds: readonly number[],
): Promise<ContentHistoricalMaintenanceTask[]> => {
  if (taskIds.length === 0) return [];

  const rows = await c
    .get("db")
    .select({
      id: core_queue.id,
      lastError: core_queue.lastError,
      status: core_queue.status,
    })
    .from(core_queue)
    .where(
      and(
        inArray(core_queue.id, [...new Set(taskIds)]),
        eq(core_queue.pluginId, contentHistoricalMaintenanceQueueTask.pluginId),
        eq(core_queue.name, contentHistoricalMaintenanceQueueTask.name),
      ),
    );
  const byId = new Map(rows.map(row => [row.id, row]));

  return taskIds.map(taskId => {
    const row = byId.get(taskId);
    if (!row) return { error: null, status: "unresolved", taskId };

    return {
      error: row.lastError,
      status:
        row.status === "completed" || row.status === "failed"
          ? row.status
          : "accepted",
      taskId,
    };
  });
};

const REBUILD_RETRY_MS = 60_000;
const REPORTED_RECORDS = 5;

/** The queue task: repeated until every operation is completed, or given up. */
export const processContentHistoricalMaintenance = async (
  c: Context,
  { items }: ContentHistoricalMaintenancePayload,
): Promise<void> => {
  const open = (await runContentHistoricalMaintenance(c, items)).filter(
    result => result.status !== "completed",
  );
  if (open.length === 0) return;

  const summary = [
    ...Map.groupBy(
      open,
      result => `${result.contentTypeId} ${result.work} ${result.code}`,
    ),
  ]
    .map(([what, results]) => {
      const ids = results
        .slice(0, REPORTED_RECORDS)
        .map(({ itemId }) => itemId);
      const more = results.length - ids.length;

      return `${what}: ${ids.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
    })
    .join("; ");

  // Waiting for a rebuild is no failed attempt. The rebuild ends by itself:
  // its own attempts are limited.
  if (open.every(result => result.code === "rebuildActive")) {
    throw new QueueDeferError(new Date(Date.now() + REBUILD_RETRY_MS), summary);
  }

  throw new Error(summary);
};
