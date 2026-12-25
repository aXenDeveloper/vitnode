import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { inArray } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../../server/model";

import { isStaff } from "../../../lib/check-staff-permission";
import { runWithConcurrency } from "../../../lib/run-with-concurrency";
import { contentIdKey } from "../../ids";
import { contentConfirmedFilesOf } from "../../server/file-bindings";
import { contentDefinitionOf } from "../../server/model";

const STAFF_CHECK_CONCURRENCY = 10;

/** A file, and a record that names it. */
export interface ContentNamedFile {
  file: { id: number; userId: null | number; visibility: "private" | "public" };
  itemId: ContentId;
}

/**
 * Which of `named` may be served from the record that names them. On a type
 * members write, naming a file proves nothing: it has to come from the record's
 * author, from staff, or, for a private file, from a confirmation of that very
 * place (`bindContentAttachment`). Other types are written by staff, and every
 * file passes.
 *
 * Documents, file fields and the download route all ask here, so they agree.
 * It doesn't check what the reader may open. Reads the records and the
 * confirmations once for the whole list. Server-only.
 */
export const findContentFileOrigins = async (
  c: Context,
  model: AnyContentModel,
  named: readonly ContentNamedFile[],
): Promise<(itemId: ContentId, fileId: number) => boolean> => {
  const { publicWrite } = contentDefinitionOf(model);
  if (!publicWrite.enabled || !publicWrite.ownerField) return () => true;
  if (named.length === 0) return () => false;

  const keyOf = (itemId: ContentId, fileId: number): string =>
    `${fileId}:${contentIdKey(itemId)}`;
  const accepted = new Set<string>();
  const accept = ({ file, itemId }: ContentNamedFile): void => {
    accepted.add(keyOf(itemId, file.id));
  };

  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const records: { id: unknown; owner: unknown }[] = await c
    .get("db")
    .select({ id: columns.id, owner: columns[publicWrite.ownerField] })
    .from(table)
    .where(
      inArray(columns.id, [...new Set(named.map(({ itemId }) => itemId))]),
    );
  const owners = new Map(
    records.map(({ id, owner }) => [contentIdKey(id as ContentId), owner]),
  );

  const byAuthor = ({ file, itemId }: ContentNamedFile): boolean =>
    file.userId !== null && owners.get(contentIdKey(itemId)) === file.userId;

  // Cached, and asked once per uploader who isn't the author.
  const uploaders = new Set(
    named.flatMap(entry =>
      entry.file.userId === null || byAuthor(entry) ? [] : [entry.file.userId],
    ),
  );
  const staff = new Set<number>();
  await runWithConcurrency(
    [...uploaders],
    STAFF_CHECK_CONCURRENCY,
    async userId => {
      if (
        (await isStaff(c, { type: "admin", userId })) ||
        (await isStaff(c, { type: "moderator", userId }))
      ) {
        staff.add(userId);
      }
    },
    "stop-on-error",
  );

  const unconfirmed: ContentNamedFile[] = [];
  for (const entry of named) {
    const { userId, visibility } = entry.file;
    if (byAuthor(entry) || (userId !== null && staff.has(userId))) {
      accept(entry);
    } else if (visibility === "private") unconfirmed.push(entry);
  }

  if (unconfirmed.length > 0) {
    const confirmed = await contentConfirmedFilesOf(
      c,
      model,
      [...new Set(unconfirmed.map(({ itemId }) => itemId))],
      [...new Set(unconfirmed.map(({ file }) => file.id))],
    );
    for (const entry of unconfirmed) {
      if (confirmed.get(contentIdKey(entry.itemId))?.has(entry.file.id)) {
        accept(entry);
      }
    }
  }

  return (itemId, fileId) => accepted.has(keyOf(itemId, fileId));
};
