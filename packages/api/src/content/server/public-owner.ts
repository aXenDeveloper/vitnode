import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";
import type { ContentViewerPermissions } from "./public-permissions";

import { core_content_submissions as submissions } from "../../database/content-submissions";
import { ContentPublicWriteDenied } from "../errors";
import { contentIdKey } from "../ids";
import { permissionsForRows } from "./public-permissions";
import { contentPublicWriteOwnerOf } from "./public-write-authorization";
import { isContentBaseRowPublic } from "./visibility";

const PAGE_SIZE = 20;

/**
 * Build a summary from a permission-checked record for a member's own list.
 * Staff grants never change who owns a record. Only a public, member-writable
 * text field can supply the title. No private values or review notes escape.
 */
export const contentOwnerSummary = (
  definition: AnyContentTypeDefinition,
  row: Record<string, unknown>,
  userId: number,
  permission: Pick<
    ContentViewerPermissions,
    "canDelete" | "canEdit" | "canRead"
  >,
  pending: boolean,
) => {
  if (
    !permission.canRead ||
    row.hiddenAt != null ||
    row.deletedAt != null ||
    contentPublicWriteOwnerOf(definition, row) !== userId
  ) {
    return null;
  }

  const field = definition.publicWrite.create.fields.find(
    name =>
      definition.fields[name]?.kind === "text" &&
      definition.publicApi.fields.includes(name),
  );
  const title = field ? row[field] : null;

  return {
    canDelete: permission.canDelete,
    canEdit: permission.canEdit,
    id: contentIdKey(row.id as ContentId),
    pending,
    published: isContentBaseRowPublic(row),
    title: typeof title === "string" ? title : null,
  };
};

export const listOwnContent = async (
  c: Context,
  model: ContentModel<AnyContentTypeDefinition>,
  pluginId: string,
  page: number,
) => {
  const user = c.get("user");
  const { definition } = model;
  const owner = definition.publicWrite.ownerField;
  if (!user || !owner || !definition.publicWrite.create.enabled) {
    throw new ContentPublicWriteDenied({
      contentTypeId: definition.id,
      reason: user ? "notFound" : "unauthenticated",
    });
  }

  const db = c.get("db");
  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const records = (await db
    .select()
    .from(table)
    .where(
      and(
        eq(columns[owner], user.id),
        columns.hiddenAt ? isNull(columns.hiddenAt) : undefined,
        columns.deletedAt ? isNull(columns.deletedAt) : undefined,
      ),
    )
    .orderBy(desc(columns.createdAt), desc(columns.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE)) as Record<string, unknown>[];

  const rows = records.slice(0, PAGE_SIZE);
  if (!rows.length) return { hasMore: false, items: [] };

  const ids = rows.map(row => row.id as ContentId);
  const [permissions, pending] = await Promise.all([
    permissionsForRows(c, model, { ids, pluginId, rows }),
    db
      .select({ id: submissions.itemId })
      .from(submissions)
      .where(
        and(
          eq(submissions.contentTypeId, definition.id),
          eq(submissions.authorId, user.id),
          eq(submissions.status, "pending"),
          inArray(submissions.itemId, ids.map(contentIdKey)),
        ),
      ),
  ]);
  const byId = new Map(permissions.map(entry => [entry.id, entry]));
  const waiting = new Set(pending.map(entry => entry.id));
  const items = rows.flatMap(row => {
    const id = row.id as ContentId;
    const permission = byId.get(id);
    if (!permission) return [];

    const item = contentOwnerSummary(
      definition,
      row,
      user.id,
      permission,
      waiting.has(contentIdKey(id)),
    );

    return item ? [item] : [];
  });

  return { hasMore: records.length > PAGE_SIZE, items };
};
