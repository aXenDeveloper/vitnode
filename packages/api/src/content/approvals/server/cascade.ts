import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../../server/model";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";
import type { ContentSubmissionRow } from "./submissions";

import { core_content_submissions } from "../../../database/content-submissions";
import { contentRelationTargetOf } from "../../containers/association";
import { contentIdKey } from "../../ids";
import { contentDefinitionOf } from "../../server/model";
import { recordContentApprovalResolved } from "../../server/notifications/intents";

type CascadedContentSubmission = Pick<
  ContentSubmissionRow,
  "contentTypeId" | "id" | "itemId"
>;

interface CascadingRelation {
  column: PgColumn;
  contentTypeId: string;
  model: AnyContentModel;
}

const registeredModels = (c: Context): AnyContentModel[] =>
  ((c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]).map(
    entry => entry.model,
  );

/** The relations whose foreign key deletes a record along with its target. */
const cascadingRelationsTo = (
  models: readonly AnyContentModel[],
  targetId: string,
): CascadingRelation[] =>
  models.flatMap(model => {
    const { fields, id } = contentDefinitionOf(model);
    const columns = model.columns as Record<string, PgColumn>;

    return Object.entries(fields).flatMap(([name, field]) =>
      // A to-many relation cascades to its junction row, not to the record.
      field.kind === "relation" &&
      !field.multiple &&
      field.onDelete === "cascade" &&
      contentRelationTargetOf(field)?.id === targetId
        ? [{ column: columns[name], contentTypeId: id, model }]
        : [],
    );
  });

/** Whether deleting a record of this type can delete other content with it. */
export const hasCascadingContent = (
  c: Context,
  definition: AnyContentTypeDefinition,
): boolean =>
  cascadingRelationsTo(registeredModels(c), definition.id).length > 0;

/**
 * The pending submissions of every record a delete of `id` takes with it
 * through `onDelete: "cascade"` relations, at any depth. The database removes
 * those records without running service code, so call this before the `DELETE`,
 * in its transaction, and pass the result to
 * {@link cancelCascadedContentSubmissions} once the row is gone.
 */
export const findCascadedContentSubmissions = async (
  c: Context,
  tx: ContentDatabase,
  {
    columns,
    definition,
    table,
  }: {
    columns: Record<string, PgColumn>;
    definition: AnyContentTypeDefinition;
    table: PgTable;
  },
  id: ContentId,
): Promise<CascadedContentSubmission[]> => {
  const models = registeredModels(c);
  const rootId = definition.id;
  const relations = new Map<string, CascadingRelation[]>();
  const types = [rootId];
  for (const type of types) {
    const found = cascadingRelationsTo(models, type);
    relations.set(type, found);
    for (const { contentTypeId } of found) {
      if (!types.includes(contentTypeId)) types.push(contentTypeId);
    }
  }
  if (types.length === 1 && relations.get(rootId)?.length === 0) return [];

  // A new child's foreign key check waits for this lock, so none can be
  // submitted between the read below and the delete.
  await tx
    .select({ id: columns.id })
    .from(table)
    .where(eq(columns.id, id))
    .limit(1)
    .for("update");

  const pending = await tx
    .select({
      contentTypeId: core_content_submissions.contentTypeId,
      id: core_content_submissions.id,
      itemId: core_content_submissions.itemId,
    })
    .from(core_content_submissions)
    .where(
      and(
        inArray(core_content_submissions.contentTypeId, types),
        eq(core_content_submissions.status, "pending"),
      ),
    );
  if (pending.length === 0) return [];

  const keyOf = (contentTypeId: string, itemId: ContentId) =>
    `${contentTypeId}:${contentIdKey(itemId)}`;
  const rootKey = keyOf(rootId, id);
  const reached = new Set([rootKey]);
  const levels: { contentTypeId: string; ids: ContentId[] }[] = [
    { contentTypeId: rootId, ids: [id] },
  ];
  for (const level of levels) {
    for (const relation of relations.get(level.contentTypeId) ?? []) {
      // One transaction, and each level is found through the one before.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const rows = (await tx
        .select({ id: (relation.model.columns as Record<string, PgColumn>).id })
        .from(relation.model.table)
        .where(inArray(relation.column, level.ids))) as { id: ContentId }[];
      const ids = rows
        .map(row => row.id)
        .filter(itemId => !reached.has(keyOf(relation.contentTypeId, itemId)));
      if (ids.length === 0) continue;

      for (const itemId of ids) {
        reached.add(keyOf(relation.contentTypeId, itemId));
      }
      levels.push({ contentTypeId: relation.contentTypeId, ids });
    }
  }
  // The record's own submission is cancelled by its delete.
  reached.delete(rootKey);

  return pending.filter(row =>
    reached.has(keyOf(row.contentTypeId, row.itemId)),
  );
};

/** Ends the submissions {@link findCascadedContentSubmissions} found. */
export const cancelCascadedContentSubmissions = async (
  c: Context,
  tx: ContentDatabase,
  submissions: readonly CascadedContentSubmission[],
): Promise<void> => {
  if (submissions.length === 0) return;

  const cancelled = await tx
    .update(core_content_submissions)
    .set({ decidedAt: new Date(), status: "cancelled" })
    .where(
      and(
        inArray(
          core_content_submissions.id,
          submissions.map(row => row.id),
        ),
        eq(core_content_submissions.status, "pending"),
      ),
    )
    .returning({
      contentTypeId: core_content_submissions.contentTypeId,
      id: core_content_submissions.id,
      itemId: core_content_submissions.itemId,
    });
  // One transaction: its connection runs one statement at a time.
  // react-doctor-disable-next-line react-doctor/async-await-in-loop
  for (const row of cancelled) await recordContentApprovalResolved(c, tx, row);
};
