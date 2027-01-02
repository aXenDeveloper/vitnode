import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { ContentId } from "../ids";
import type { ContentDatabase } from "./service";

import { core_content_views } from "../../database/content-views";
import { importInputIssue } from "../../lib/import-input";
import { contentIdKey, parseContentId } from "../ids";
import { contentDefinitionOf, findContentModel } from "./model";
import { addContentViews, readContentViewCounts } from "./views";

/**
 * The highest total one {@link insertHistoricalViews} call adds. Plugins read
 * counts as `integer`, up to 2,147,483,647, so this leaves more than half of it
 * to the views that follow.
 */
export const HISTORICAL_VIEWS_MAX = 1_000_000_000;

const COUNT_MAX = 2_147_483_647;

/**
 * Why a total wasn't imported.
 *
 * - `invalid`: a value of the wrong type or out of its range, such as a
 *   negative total, or a `claim` that answered something else than a boolean.
 * - `not_allowed`: a key an import can't set.
 * - `target_unsupported`: no installed plugin registers this content type, or
 *   it has no `views`.
 * - `target_unknown`: no such record, or only the placeholder of a deleted one.
 * - `total_too_large`: with the views counted here, the count would be higher
 *   than plugins can read.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type ContentViewsImportErrorCode =
  | "invalid"
  | "not_allowed"
  | "target_unknown"
  | "target_unsupported"
  | "total_too_large"
  | "transaction_required";

/**
 * A total was refused. Nothing was written and `claim` wasn't called, so the
 * caller's transaction stays usable. The one exception is a `claim` with a wrong
 * answer (`field: "claim"`): roll back what it wrote.
 */
export class ContentViewsImportError extends Error {
  constructor(
    code: ContentViewsImportErrorCode,
    message: string,
    { field = null }: { field?: null | string } = {},
  ) {
    super(message);
    this.name = "ContentViewsImportError";
    this.code = code;
    this.field = field;
  }

  readonly code: ContentViewsImportErrorCode;
  /** The refused key, such as `views`. */
  readonly field: null | string;
}

/** The views a record had in another system, for {@link insertHistoricalViews}. */
export interface HistoricalViews {
  /**
   * Writes the row of your own map that says "the views of this source record
   * are imported", through the `tx` it gets, and answers whether the row is new.
   * `false` when it was there already. The row needs a unique key, because that
   * is the only thing that stops a total from being added twice. Called once,
   * after every other check.
   */
  claim: (tx: ContentDatabase) => Promise<boolean>;
  /** The id of a content type with `views`, such as `forum.topic`. */
  contentTypeId: string;
  /** The record's id. */
  itemId: ContentId;
  /** The total, a whole number from 0 to {@link HISTORICAL_VIEWS_MAX}. */
  views: number;
}

/**
 * - `imported`: `views` were added. `before` is what was counted here until
 *   then, and `count` is the sum.
 * - `unchanged`: `claim` answered `false`. Nothing was added.
 * - `conflict` `lower`: `claim` answered `false`, but the record has fewer views
 *   than `views`. Counts never go down, so either the total is another one now
 *   or the count was lost, for example with a record that was deleted and
 *   created again. Nothing was written.
 */
export type HistoricalViewsResult =
  | { before: number; count: number; status: "imported" }
  | { count: number; reason: "lower"; status: "conflict" }
  | { count: number; status: "unchanged" };

const inputSchema = z.strictObject({
  claim: z.custom<HistoricalViews["claim"]>(
    value => typeof value === "function",
    "is not a function",
  ),
  contentTypeId: z.string().min(1).max(100),
  itemId: z.union([z.number(), z.string()]),
  views: z.number().int().min(0).max(HISTORICAL_VIEWS_MAX),
});

const parseInput = (input: HistoricalViews): HistoricalViews => {
  const parsed = inputSchema.safeParse(input);
  if (parsed.success) return parsed.data;

  const { field, message, unknownKey } = importInputIssue(parsed.error);
  if (unknownKey) {
    throw new ContentViewsImportError(
      "not_allowed",
      `Imported views can't set "${field}".`,
      { field },
    );
  }
  throw new ContentViewsImportError(
    "invalid",
    `"${field}" of the imported views: ${message}`,
    { field: field || null },
  );
};

/** Validate and lock every distinct target before claiming any source row. */
const lockTargets = async (
  c: Context,
  tx: ContentDatabase,
  inputs: HistoricalViews[],
): Promise<ContentId[]> => {
  const { contentTypeId } = inputs[0];
  if (inputs.some(input => input.contentTypeId !== contentTypeId)) {
    throw new ContentViewsImportError("invalid", "Pass one content type.", {
      field: "contentTypeId",
    });
  }
  const model = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  )?.model;
  const definition = model && contentDefinitionOf(model);
  if (!model || !definition?.views.enabled) {
    throw new ContentViewsImportError(
      "target_unsupported",
      "No installed plugin counts views of this content type.",
      { field: "contentTypeId" },
    );
  }
  const ids = inputs.map(({ itemId }) => {
    const id = parseContentId(definition.idStrategy, itemId);
    if (id === null) {
      throw new ContentViewsImportError(
        "invalid",
        '"itemId" isn\'t an id of it.',
        { field: "itemId" },
      );
    }

    return id;
  });
  if (new Set(ids).size !== ids.length) {
    throw new ContentViewsImportError("invalid", "A record is named twice.", {
      field: "itemId",
    });
  }

  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const rows = (await tx
    .select({
      id: columns.id,
      ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
    })
    .from(table)
    .where(inArray(columns.id, ids))
    // Its deletion removes the count too, so it has to wait for this one.
    .for("key share")) as { deletedAt?: Date | null; id: ContentId }[];
  if (rows.length !== ids.length || rows.some(row => row.deletedAt)) {
    throw new ContentViewsImportError("target_unknown", "No such record.", {
      field: "itemId",
    });
  }

  return ids;
};

/**
 * Adds the views a record had in another system to its count, inside the
 * caller's transaction and in one statement, whatever the number. For trusted
 * server code, such as an import script: it checks no permission. Server-only.
 *
 * **Your map decides whether the total was added before.** A record has one
 * count, which doesn't say where its views came from. So `claim` writes your
 * map's row in the same transaction, and the total is added only when that row
 * is new. Both are committed together or not at all, so repeat the call whenever
 * you don't know how it ended, also after a crash right after the commit.
 *
 * Views counted here stay: the total is added to them, and views that arrive
 * meanwhile are added after the commit. They wait for it, so keep the
 * transaction short.
 *
 * Nobody hears about it: no event, no notification and no Activity Logs entry.
 * Nothing is left to do after the commit: pages show the new count like that of
 * any other view. The record's place in search doesn't change, because it
 * depends on recent views.
 *
 * @throws {ContentViewsImportError} Before anything is written; branch on
 * `code`.
 *
 * @example
 * ```ts
 * import { insertHistoricalViews } from "@vitnode/api/content/server";
 *
 * await c.get("db").transaction(async tx => {
 *   const result = await insertHistoricalViews(c, tx, {
 *     contentTypeId: "forum.topic",
 *     itemId: topicId,
 *     views: 48_210,
 *     claim: async tx =>
 *       (
 *         await tx
 *           .insert(import_views)
 *           .values({ sourceId: "topic:17", views: 48_210 })
 *           .onConflictDoNothing()
 *           .returning({ sourceId: import_views.sourceId })
 *       ).length === 1,
 *   });
 *   if (result.status === "conflict") report(result.reason);
 * });
 * ```
 */
export const insertHistoricalViews = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalViews,
): Promise<HistoricalViewsResult> => {
  // Without a transaction the claim could stay without its views.
  if (!("rollback" in tx)) {
    throw new ContentViewsImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const parsed = parseInput(input);
  const { claim, contentTypeId, views } = parsed;
  const [itemId] = await lockTargets(c, tx, [parsed]);
  const readCount = async (): Promise<number> =>
    (await readContentViewCounts(tx, { contentTypeId, itemIds: [itemId] })).get(
      contentIdKey(itemId),
    ) ?? 0;

  // Views that arrive after this read can't use up what `HISTORICAL_VIEWS_MAX`
  // leaves.
  if ((await readCount()) + views > COUNT_MAX) {
    throw new ContentViewsImportError(
      "total_too_large",
      "The record's count would be too high.",
      { field: "views" },
    );
  }

  const claimed: unknown = await claim(tx);
  if (typeof claimed !== "boolean") {
    throw new ContentViewsImportError(
      "invalid",
      '"claim" has to answer true or false. Roll back what it wrote.',
      { field: "claim" },
    );
  }
  if (!claimed) {
    // Read again: the claim may have waited for the one that added them.
    const count = await readCount();

    return count < views
      ? { count, reason: "lower", status: "conflict" }
      : { count, status: "unchanged" };
  }

  const count =
    views === 0
      ? await readCount()
      : await addContentViews(tx, { contentTypeId, itemId }, views);

  return { before: count - views, count, status: "imported" };
};

/**
 * Import up to 1,000 totals for distinct records of one content type.
 * Uses the same claim contract as {@link insertHistoricalViews}. All targets
 * are checked before the first claim. Return values follow input order.
 *
 * @throws {ContentViewsImportError} Roll back the batch on any error.
 *
 * @example
 * ```ts
 * const results = await insertHistoricalViewsBatch(c, tx, totals);
 * ```
 */
export const insertHistoricalViewsBatch = async (
  c: Context,
  tx: ContentDatabase,
  inputs: readonly HistoricalViews[],
): Promise<HistoricalViewsResult[]> => {
  if (!("rollback" in tx)) {
    throw new ContentViewsImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  if (!Array.isArray(inputs) || inputs.length > 1000) {
    throw new ContentViewsImportError("invalid", "Pass up to 1,000 totals.");
  }
  if (!inputs.length) return [];

  const totals = Array.from(inputs, parseInput);
  const { contentTypeId } = totals[0];
  const itemIds = await lockTargets(c, tx, totals);
  const keys = itemIds.map(id => contentIdKey(id));
  const read = async () =>
    await readContentViewCounts(tx, { contentTypeId, itemIds });
  const before = await read();
  for (const [index, { views }] of totals.entries()) {
    if ((before.get(keys[index]) ?? 0) + views > COUNT_MAX) {
      throw new ContentViewsImportError(
        "total_too_large",
        "The record's count would be too high.",
        { field: "views" },
      );
    }
  }

  const claimed = new Set<string>();
  for (const [index, { claim }] of totals.entries()) {
    // Callbacks share this transaction and may depend on the previous claim.
    const added: unknown = await claim(tx);
    if (typeof added !== "boolean") {
      throw new ContentViewsImportError("invalid", "Expected a boolean.", {
        field: "claim",
      });
    }
    if (added) claimed.add(keys[index]);
  }

  const t = core_content_views;
  const updatedAt = new Date();
  const values = totals.flatMap(({ views }, index) => {
    const itemId = keys[index];

    return claimed.has(itemId) && views > 0
      ? [{ contentTypeId, count: views, itemId, updatedAt }]
      : [];
  });
  // A claim can wait for a concurrent import. Read unchanged counts again.
  const counts = values.length === totals.length ? before : await read();
  if (values.length) {
    const rows = await tx
      .insert(t)
      .values(values)
      .onConflictDoUpdate({
        target: [t.contentTypeId, t.itemId],
        set: {
          count: sql`${t.count} + excluded."count"`,
          updatedAt,
        },
      })
      .returning({ count: t.count, itemId: t.itemId });
    if (rows.length !== values.length) {
      throw new Error("Missing view count in the insert result.");
    }
    for (const row of rows) counts.set(row.itemId, row.count);
  }

  return totals.map(({ views }, index): HistoricalViewsResult => {
    const key = keys[index];
    const count = counts.get(key) ?? 0;
    if (claimed.has(key)) {
      return { before: count - views, count, status: "imported" };
    }

    return count < views
      ? { count, reason: "lower", status: "conflict" }
      : { count, status: "unchanged" };
  });
};
