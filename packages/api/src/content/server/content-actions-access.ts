import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, inArray, isNotNull } from "drizzle-orm";

import type { CONTENT_CLOSE_ACTIONS } from "../const";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentVisibilityAction } from "../visibility";
import type { ContentModel } from "./model";

import { resolveOwnContentPolicy } from "../../lib/own-content-policy";
import { CONTENT_PERMISSIONS } from "../const";
import {
  canModerateContent,
  resolveContentRowContainer,
} from "../containers/server/policy";
import { contentIdKey } from "../ids";
import { isContentHidden, isContentTrashed } from "../visibility";
import {
  canEditContentType,
  canModerateContentVisibility,
} from "./hidden-access";
import { contentPublicWriteOwnerOf } from "./public-write-authorization";
import { contentThreadTarget } from "./thread-access";

interface ContentRecordAccessArgs<
  TDefinition extends AnyContentTypeDefinition,
> {
  model: ContentModel<TDefinition>;
  pluginId: string;
  row: Record<string, unknown>;
}

/** `close` or `reopen`. */
export type ContentCloseAction = (typeof CONTENT_CLOSE_ACTIONS)[number];

const isOwnerOf = (
  c: Context,
  definition: AnyContentTypeDefinition,
  row: Record<string, unknown>,
): boolean => {
  const user = c.get("user");

  return (
    user !== null && contentPublicWriteOwnerOf(definition, row) === user.id
  );
};

/**
 * Whether the visitor may hide or unhide this record from the site. Moderators
 * (`can_hide`) may do both to any record. Its author may when one of their roles
 * has "Allow hiding own content" - and may unhide only what they hid
 * themselves, never what a moderator hid. Without `action`, the one the
 * record's state calls for. Server-only.
 */
export const canHideContentRecord = async <
  TDefinition extends AnyContentTypeDefinition,
>(
  c: Context,
  {
    action,
    model,
    pluginId,
    row,
  }: ContentRecordAccessArgs<TDefinition> & {
    action?: ContentVisibilityAction;
  },
): Promise<boolean> => {
  const { definition } = model;
  const user = c.get("user");
  if (!user || !definition.visibility.enabled) return false;

  const itemId = row.id as ContentId;
  if (await canModerateContentVisibility(c, { itemId, model, pluginId })) {
    return true;
  }
  if (!isOwnerOf(c, definition, row)) return false;
  if (!(await resolveOwnContentPolicy(c, user)).hide) return false;

  const unhiding =
    (action ?? (isContentHidden(row) ? "unhide" : "hide")) === "unhide";

  return unhiding ? row.hiddenBy === user.id : true;
};

/**
 * Whether the visitor may delete this record from the site: a moderator with
 * `can_delete` for the record's container, staff with the AdminCP
 * `can_delete`, or its author when one of their roles has "Allow deleting own
 * content". Server-only.
 */
export const canDeleteContentRecord = async <
  TDefinition extends AnyContentTypeDefinition,
>(
  c: Context,
  { model, pluginId, row }: ContentRecordAccessArgs<TDefinition>,
): Promise<boolean> => {
  const { definition } = model;
  const user = c.get("user");
  if (!user || !definition.publicWrite.enabled) return false;
  if (row.deletedAt !== null && row.deletedAt !== undefined) return false;
  if (isContentTrashed(row)) return false;

  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    definition,
    row,
  );
  if (
    (await canModerateContent(c, {
      container,
      definition,
      permission: CONTENT_PERMISSIONS.delete,
      pluginId,
    })) ||
    (await canEditContentType(c, {
      definition,
      permission: CONTENT_PERMISSIONS.delete,
      pluginId,
    }))
  ) {
    return true;
  }

  return (
    isOwnerOf(c, definition, row) &&
    (await resolveOwnContentPolicy(c, user)).delete
  );
};

/** Whether a moderator or its author has closed the record (`closedAt` is set). */
export const isContentClosed = (row: { closedAt?: unknown }): boolean =>
  row.closedAt !== null && row.closedAt !== undefined && row.closedAt !== "";

/**
 * Whether the visitor may close this record to new comments and replies, or
 * reopen it. Moderators with `can_close` for the record's container may do
 * both to any record. Its author may when one of their roles has "Allow
 * closing own content" - and may reopen only what they closed themselves,
 * never what a moderator closed. Without `action`, the one the record's state
 * calls for. Needs `close`. Server-only.
 */
export const canCloseContentRecord = async <
  TDefinition extends AnyContentTypeDefinition,
>(
  c: Context,
  {
    action,
    model,
    pluginId,
    row,
  }: ContentRecordAccessArgs<TDefinition> & {
    action?: ContentCloseAction;
  },
): Promise<boolean> => {
  const { definition } = model;
  const user = c.get("user");
  if (!user || !definition.close.enabled) return false;

  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    definition,
    row,
  );
  if (
    await canModerateContent(c, {
      container,
      definition,
      permission: CONTENT_PERMISSIONS.close,
      pluginId,
    })
  ) {
    return true;
  }
  if (!isOwnerOf(c, definition, row)) return false;
  if (!(await resolveOwnContentPolicy(c, user)).close) return false;

  const reopening =
    (action ?? (isContentClosed(row) ? "reopen" : "close")) === "reopen";

  return reopening ? row.closedBy === user.id : true;
};

/**
 * Whether the visitor may still comment and reply under this closed record: a
 * moderator with `can_comment_closed` for its container. `true` for a record
 * that is not closed. Server-only.
 */
export const canCommentOnContentRecord = async (
  c: Context,
  {
    definition,
    pluginId,
    row,
  }: {
    definition: AnyContentTypeDefinition;
    pluginId: string;
    row: Record<string, unknown>;
  },
): Promise<boolean> => {
  if (!definition.close.enabled || !isContentClosed(row)) return true;

  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    definition,
    row,
  );

  return await canModerateContent(c, {
    container,
    definition,
    permission: CONTENT_PERMISSIONS.commentClosed,
    pluginId,
  });
};

/**
 * For a thread type whose root has `close`, which of `rootIds` the visitor may
 * still comment under: open roots, and closed ones where they are a moderator
 * with `can_comment_closed`. Keyed by `contentIdKey`; a root that was not
 * found is left out, and so is every id when the root cannot be closed - the
 * caller reads a missing key as "open". Server-only.
 */
export const contentThreadRootsClosedTo = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  rootIds: readonly ContentId[],
): Promise<Set<string>> => {
  const closedTo = new Set<string>();
  const target = contentThreadTarget(definition);
  if (!target?.close.enabled || rootIds.length === 0) return closedTo;

  const entry = (c.get("core")?.contentModels ?? []).find(
    candidate => candidate.model.definition.id === target.id,
  );
  if (!entry) return closedTo;

  const rootModel = entry.model;
  const table: PgTable = rootModel.table;
  const columns = rootModel.columns as Record<string, PgColumn>;
  const rows = (await c
    .get("db")
    .select()
    .from(table)
    .where(
      and(
        inArray(columns.id, [...new Set(rootIds)] as never[]),
        isNotNull(columns.closedAt),
      ),
    )) as Record<string, unknown>[];

  await Promise.all(
    rows.map(async row => {
      if (
        !(await canCommentOnContentRecord(c, {
          definition: target,
          pluginId: entry.pluginId,
          row,
        }))
      ) {
        closedTo.add(contentIdKey(row.id as ContentId));
      }
    }),
  );

  return closedTo;
};
