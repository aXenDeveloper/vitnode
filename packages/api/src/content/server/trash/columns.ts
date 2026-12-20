import type { PgColumn } from "drizzle-orm/pg-core";

import type { AnyContentModel } from "../model";

/**
 * The tombstone columns of a content type with `trash`, for a query that
 * selects explicit columns and then checks the row with
 * `isContentBaseRowPublic` or `isContentTrashed`. Empty without `trash`, so
 * the spread is safe on every model. Server-only.
 *
 * @example
 * ```ts
 * const [row] = await db
 *   .select({ id: topics.id, status: topics.status, ...contentTrashSelection(topicContent) })
 *   .from(topics);
 * if (isContentTrashed(row)) return null;
 * ```
 */
export const contentTrashSelection = (
  model: Pick<AnyContentModel, "columns" | "definition">,
): Record<string, PgColumn> => {
  if (!model.definition.trash.enabled) return {};
  const columns = model.columns as Record<string, PgColumn>;

  return {
    trashedAt: columns.trashedAt,
    trashedBy: columns.trashedBy,
    trashExpiresAt: columns.trashExpiresAt,
    trashOperationId: columns.trashOperationId,
  };
};
