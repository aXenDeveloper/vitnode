import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { z } from "zod";

import type { ContentId } from "../ids";
import type { ContentDatabase } from "./service";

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

/** The record's id, once it is sure that the record exists and stays until the commit. */
const lockTarget = async (
  c: Context,
  tx: ContentDatabase,
  { contentTypeId, itemId }: HistoricalViews,
): Promise<ContentId> => {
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
  const id = parseContentId(definition.idStrategy, itemId);
  if (id === null) {
    throw new ContentViewsImportError(
      "invalid",
      '"itemId" isn\'t an id of it.',
      {
        field: "itemId",
      },
    );
  }

  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const [row] = (await tx
    .select({
      id: columns.id,
      ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
    })
    .from(table)
    .where(eq(columns.id, id))
    // Its deletion removes the count too, so it has to wait for this one.
    .for("key share")) as { deletedAt?: Date | null; id: ContentId }[];
  if (!row || row.deletedAt) {
    throw new ContentViewsImportError("target_unknown", "No such record.", {
      field: "itemId",
    });
  }

  return id;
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
  const itemId = await lockTarget(c, tx, parsed);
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
      : // Nobody knows which days they came from, so no day in Analytics gets them.
        await addContentViews(tx, { contentTypeId, itemId }, views, null);

  return { before: count - views, count, status: "imported" };
};
