import type { PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { desc, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentWorkflow } from "../workflow";
import type { ContentModel } from "./model";

import { core_content_workflows as history } from "../../database/content-workflows";
import { core_users } from "../../database/users";
import { checkStaffPermission } from "../../lib/check-staff-permission";
import { buildRoute } from "../../lib/route";
import { CONTENT_PERMISSIONS } from "../const";
import { contentEventDefinitionOf } from "../event-definitions";
import { contentIdKey } from "../ids";
import { contentAdminStaffPermission } from "../registry";
import { advanceWorkflow, workflowActions } from "../workflow";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  readJson,
} from "./route-helpers";
import { workflowKey } from "./workflow-store";

const command = z
  .object({
    action: z.string().min(1).max(64),
    version: z.number().int().nonnegative(),
  })
  .strict();

const snapshot = z.object({
  actions: z.array(z.string()),
  assignee: z.string().nullable(),
  history: z.array(
    z.object({
      action: z.string(),
      actor: z.string().nullable(),
      at: z.string(),
      state: z.string(),
      version: z.number(),
    }),
  ),
  state: z.string(),
  version: z.number(),
});

export const buildWorkflowRoutes = <
  T extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<T>,
  pluginId: P,
  workflow: ContentWorkflow,
) => {
  const { definition } = model;
  const params = definition.schemas.params;
  const adminStaffPermission = contentAdminStaffPermission(
    pluginId,
    definition,
    CONTENT_PERMISSIONS.edit,
  );
  const check = async (c: Context) => {
    const actorId = c.get("admin")?.user?.id;
    if (!actorId) throw new HTTPException(401);
    const permission = (key: "can_view" | "can_publish") =>
      checkStaffPermission(c, {
        module: definition.permissionModule,
        permission: key,
        plugin: pluginId,
        type: "admin",
      });
    if (!(await permission("can_view"))) throw new HTTPException(403);
    return {
      actorId,
      canPublish:
        definition.publication.enabled && (await permission("can_publish")),
    };
  };
  const initial = { assigneeId: null, state: workflow.initial, version: 0 };
  const errors = {
    400: { description: "Invalid workflow command or identifier" },
    403: { description: "Action not available for this editor" },
    404: { description: "Record not found" },
  };

  const read = buildRoute({
    pluginId,
    adminStaffPermission,
    route: {
      method: "get",
      path: "/{id}/workflow",
      description: "View the current workflow and the last 30 decisions",
      request: { params },
      responses: {
        ...errors,
        200: jsonResponse(snapshot, "Editorial workflow"),
      },
    },
    handler: async c => {
      const { actorId, canPublish } = await check(c);
      const id = contentIdentifier(c, definition);
      if (!(await model.service(c).findRowById(id)))
        throw new HTTPException(404);
      const db = c.get("db");
      const rows = await db
        .select()
        .from(history)
        .where(workflowKey(definition.id, id))
        .orderBy(desc(history.version))
        .limit(30);
      const current = rows[0] ?? initial;
      const ids = new Set(
        rows
          .map(row => row.actorId)
          .filter((value): value is number => value !== null),
      );
      if (current.assigneeId !== null) ids.add(current.assigneeId);
      const people = ids.size
        ? await db
            .select({ id: core_users.id, name: core_users.name })
            .from(core_users)
            .where(inArray(core_users.id, [...ids]))
        : [];
      const names = new Map(people.map(person => [person.id, person.name]));
      return c.json(
        {
          actions: workflowActions(workflow, current, actorId, canPublish),
          assignee: current.assigneeId
            ? (names.get(current.assigneeId) ?? null)
            : null,
          history: rows.map(row => ({
            action: row.action,
            actor: row.actorId ? (names.get(row.actorId) ?? null) : null,
            at: row.createdAt.toISOString(),
            state: row.state,
            version: row.version,
          })),
          state: current.state,
          version: current.version,
        },
        200,
      );
    },
  });
  const write = buildRoute({
    pluginId,
    adminStaffPermission,
    route: {
      method: "post",
      path: "/{id}/workflow",
      description: "Change the editorial state or claim a record",
      request: { params, body: jsonBody(command) },
      responses: {
        ...errors,
        200: jsonResponse(
          z.object({ version: z.number() }),
          "Workflow updated",
        ),
        409: { description: "Another editor acted first" },
      },
    },
    handler: async c => {
      const { actorId, canPublish } = await check(c);
      const id = contentIdentifier(c, definition);
      const input = await readJson(c, command);
      const position = await c.get("db").transaction(async tx => {
        // Serialize the first claim as well as later transitions, including deletes.
        const [row] = await tx
          .select({ id: model.columns.id })
          .from(model.table as PgTable)
          .where(eq(model.columns.id, id))
          .for("update");
        if (!row) throw new HTTPException(404);
        const [latest] = await tx
          .select()
          .from(history)
          .where(workflowKey(definition.id, id))
          .orderBy(desc(history.version))
          .limit(1);
        const next = advanceWorkflow(
          workflow,
          latest ?? initial,
          actorId,
          canPublish,
          input,
        );
        if (next === "conflict") throw new HTTPException(409);
        if (next === "forbidden") throw new HTTPException(403);
        await tx.insert(history).values({
          ...next,
          action: input.action,
          actorId,
          contentTypeId: definition.id,
          itemId: contentIdKey(id),
        });
        return next;
      });
      // Only staff tools subscribe. Public content, search and page caches did not change.
      await c
        .get("events")
        .emit(
          contentEventDefinitionOf(definition, "workflow_changed"),
          {
            ...position,
            contentId: id,
            actorUserId: actorId,
            action: input.action,
          },
          { pluginId },
        );
      return c.json({ version: position.version }, 200);
    },
  });
  return [read, write];
};
