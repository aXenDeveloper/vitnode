import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentCloseAction } from "./content-actions-access";
import type { AnyContentModel, ContentModel } from "./model";

import { buildRoute } from "../../lib/route";
import { json } from "../../modules/openapi";
import { contentTypeName } from "../admin/labels";
import {
  canCloseContentRecord,
  contentChangedMeanwhile,
  isContentClosed,
  isContentHeldByAuthor,
} from "./content-actions-access";
import { emitContentEvent } from "./emit";
import { contentPublicStateOf } from "./page-cache";
import { readContentRowForAction } from "./public-visibility-routes";
import { contentIdentifier } from "./route-helpers";
import { isContentBaseRowPublic } from "./visibility";

/**
 * `POST /{publicApi.path}/{id}/close` and `.../reopen`: close a published
 * record to new comments and replies in its thread, or open it again.
 * Moderators with `can_close` may do it to any record; authors to their own
 * when a role allows it, and they may reopen only what they closed
 * themselves. Emits `content.{id}.closed` / `.reopened`, which also expires the
 * record's cached pages. A moderator who closes a record its author closed
 * takes the close over, without another event. Mounted for content types with
 * `close`. Server-only.
 */
export const contentCloseRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const anyModel = model as unknown as AnyContentModel;
  const name = contentTypeName(definition.id);

  const response = {
    200: json(
      z.object({
        changed: z.boolean(),
        closed: z.boolean(),
        id: schemas.params.shape.id,
      }),
      `Whether the ${name} is closed now`,
    ),
    401: { description: "Not signed in" },
    403: { description: `Not allowed to close or reopen this ${name}` },
    404: { description: `${name} not found, or not published` },
    409: {
      description: `The ${name} was closed or reopened by someone else meanwhile`,
    },
  };

  const changeClosed = async (c: Context, action: ContentCloseAction) => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Sign in first." });

    const id = contentIdentifier(c, definition);
    const row = await readContentRowForAction(c, anyModel, id);
    if (!row || !isContentBaseRowPublic({ ...row, hiddenAt: null })) {
      throw new HTTPException(404, { message: `${name} not found.` });
    }
    if (!(await canCloseContentRecord(c, { action, model, pluginId, row }))) {
      if (row.hiddenAt != null) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }
      throw new HTTPException(403, {
        message: `You cannot ${action} this ${name}.`,
      });
    }

    const closing = action === "close";
    const headers = { "Cache-Control": "private, no-store" };
    const table: PgTable = model.table;
    const columns = model.columns as Record<string, PgColumn>;
    /** Answers for a record that is already as asked. */
    const settled = async (current: Record<string, unknown>) => {
      const held =
        closing &&
        isContentHeldByAuthor(definition, current, "closedBy", user.id);
      const taken = held
        ? await c
            .get("db")
            .update(table)
            .set({
              closedBy: user.id,
              updatedAt: sql`${columns.updatedAt}`,
            })
            .where(
              and(
                eq(columns.id, id as never),
                isNotNull(columns.closedAt),
                eq(columns.closedBy, current.closedBy as never),
              ),
            )
            .returning({ id: columns.id })
        : [];
      if (held && taken.length === 0) throw contentChangedMeanwhile(definition);

      return c.json({ changed: held, closed: closing, id }, 200, headers);
    };
    if (isContentClosed(row) === closing) return await settled(row);

    const [updated] = (await c
      .get("db")
      .update(table)
      .set({
        closedAt: closing ? new Date() : null,
        closedBy: closing ? user.id : null,
        // Closing is not an edit: the record keeps its "updated" time.
        updatedAt: sql`${columns.updatedAt}`,
      })
      .where(
        and(
          eq(columns.id, id as never),
          closing
            ? isNull(columns.closedAt)
            : and(
                isNotNull(columns.closedAt),
                // Reopen only the close checked above: an author may not undo
                // one a moderator made while this request was on its way.
                row.closedBy == null
                  ? isNull(columns.closedBy)
                  : eq(columns.closedBy, row.closedBy as never),
              ),
        ),
      )
      .returning()) as Record<string, unknown>[];
    if (!updated) {
      const current = await readContentRowForAction(c, anyModel, id);
      // Someone else got there first: the record is already as asked.
      if (current && isContentClosed(current) === closing) {
        return await settled(current);
      }
      throw contentChangedMeanwhile(definition);
    }

    const options = {
      pluginId,
      publicState: contentPublicStateOf(definition, row, updated),
      row: updated,
    };
    if (closing) {
      await emitContentEvent(
        c,
        definition,
        "closed",
        {
          actorUserId: user.id,
          closedAt: updated.closedAt as Date,
          contentId: id,
        },
        options,
      );
    } else {
      await emitContentEvent(
        c,
        definition,
        "reopened",
        { actorUserId: user.id, contentId: id },
        options,
      );
    }

    return c.json({ changed: true, closed: closing, id }, 200, headers);
  };

  const close = buildRoute({
    pluginId,
    route: {
      method: "post",
      path: "/{id}/close",
      description: `Close a published ${name} to new comments and replies, as a moderator or its author`,
      request: { params: schemas.params },
      responses: response,
    },
    handler: async c => await changeClosed(c, "close"),
  });

  const reopen = buildRoute({
    pluginId,
    route: {
      method: "post",
      path: "/{id}/reopen",
      description: `Open a closed ${name} to new comments and replies again, as a moderator or the author who closed it`,
      request: { params: schemas.params },
      responses: response,
    },
    handler: async c => await changeClosed(c, "reopen"),
  });

  return [close, reopen] as const;
};
