import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";

import { core_content_automations as rules } from "../../database/content-automations";
import { checkStaffPermission } from "../../lib/check-staff-permission";
import { buildRoute } from "../../lib/route";
import { CONTENT_PERMISSIONS } from "../const";
import { contentIdKey } from "../ids";
import { contentAdminStaffPermission } from "../registry";
import {
  contentAdminAuthorGuard,
  writeContentAsAdmin,
} from "./author-standing";
import { armRule, ruleKey } from "./automations";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  readJson,
} from "./route-helpers";

const rule = z
  .object({
    action: z.string().regex(/^[a-z][a-z0-9_]{0,62}$/),
    trigger: z.enum(["publish", "idle"]),
    days: z.number().int().min(1).max(3650),
  })
  .strict();

const update = z.object({
  generation: z.uuid().nullable(),
  rule: rule.nullable(),
});
const details = z.object({
  actions: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      labels: z.record(z.string(), z.string()).optional(),
    }),
  ),
  generation: z.uuid().nullable(),
  rule: rule
    .extend({ dueAt: z.string().nullable(), lastRunAt: z.string().nullable() })
    .nullable(),
});

export const buildAutomationRoutes = <
  T extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<T>,
  pluginId: P,
) => {
  const { definition } = model;
  const { params } = definition.schemas;
  const adminStaffPermission = contentAdminStaffPermission(
    pluginId,
    definition,
    CONTENT_PERMISSIONS.publish,
  );
  const actions = [
    { key: "expire", label: "Unpublish", labels: { pl: "Wycofaj publikację" } },
    ...Object.entries(model.automationActions ?? {}).map(
      ([key, { label, labels }]) => ({ key, label, labels }),
    ),
  ];
  const check = async (c: Context) => {
    const ownerId = c.get("admin")?.user?.id;
    if (
      !ownerId ||
      !(await checkStaffPermission(c, {
        plugin: pluginId,
        module: definition.permissionModule,
        type: "admin",
        permission: "can_view",
      }))
    )
      throw new HTTPException(403);
    return ownerId;
  };
  const errors = {
    400: { description: "Unknown action or malformed rule" },
    403: { description: "Not a publisher" },
    404: { description: "Record not found" },
  };

  const read = buildRoute({
    pluginId,
    adminStaffPermission,
    route: {
      method: "get",
      path: "/{id}/automation",
      description: "Read a record's recurring rule",
      request: { params },
      responses: {
        ...errors,
        200: jsonResponse(details, "Rule and registered actions"),
      },
    },
    handler: async c => {
      await check(c);
      const id = contentIdentifier(c, definition);
      if (!(await model.service(c).findRowById(id)))
        throw new HTTPException(404);
      const [row] = await c
        .get("db")
        .select()
        .from(rules)
        .where(ruleKey(definition.id, id));
      return c.json(
        {
          actions,
          generation: row?.generation ?? null,
          rule: row
            ? {
                action: row.action,
                trigger: row.trigger,
                days: row.days,
                dueAt: row.dueAt?.toISOString() ?? null,
                lastRunAt: row.lastRunAt?.toISOString() ?? null,
              }
            : null,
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
      path: "/{id}/automation",
      description: "Set or disable a recurring rule",
      middleware: [contentAdminAuthorGuard(model, "publish")],
      request: { params, body: jsonBody(update) },
      responses: {
        ...errors,
        409: { description: "The rule changed" },
        200: jsonResponse(z.object({ saved: z.boolean() }), "Saved"),
      },
    },
    handler: async c => {
      const ownerId = await check(c);
      const id = contentIdentifier(c, definition);
      const { rule: next, generation } = await readJson(c, update);
      if (next && !actions.some(action => action.key === next.action))
        throw new HTTPException(400);
      await writeContentAsAdmin(
        c,
        model,
        { action: "publish", id },
        async tx => {
          const table: PgTable = model.table;
          const columns = model.columns as Record<string, PgColumn>;
          const [record] = await tx
            .select({ status: columns.status })
            .from(table)
            .where(eq(columns.id, id))
            .for("update");
          if (!record) throw new HTTPException(404);
          const scope = ruleKey(definition.id, id);
          const [current] = await tx
            .select()
            .from(rules)
            .where(scope)
            .for("update");
          if ((current?.generation ?? null) !== generation)
            throw new HTTPException(409);
          if (current) await tx.delete(rules).where(scope);
          if (next) {
            await tx.insert(rules).values({
              ...next,
              contentTypeId: definition.id,
              itemId: contentIdKey(id),
              generation: randomUUID(),
              ownerId,
            });
            if (record.status === "published") {
              await armRule(c, tx, definition.id, id, next.days);
            }
          }
        },
      );
      return c.json({ saved: true }, 200);
    },
  });
  return [read, write];
};
