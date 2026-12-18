import { z } from "@hono/zod-openapi";
import { eq, inArray, max, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_role_promotion_rules } from "@/database/role-automation";
import {
  rolePromotionRuleCreatedEvent,
  rolePromotionRuleDeletedEvent,
  rolePromotionRuleUpdatedEvent,
} from "@/events/roles";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { checkPromotionRule } from "@/lib/role-promotions/engine";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import {
  zodPromotionRuleInput,
  zodRuleIdParams,
} from "../role-promotions.schema";

const TARGET = "role_promotion";
const permission = coreStaffPermissions.admin.roles.canManagePromotions;
const errors = {
  400: json(
    errorSchema,
    "Invalid condition, role, duration, or a role with staff powers",
  ),
  403: { description: "Access Denied" },
};

export const createPromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/",
    description: "Create a promotion rule; it runs last (Admin only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodPromotionRuleInput } },
      },
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Rule created"),
      ...errors,
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const error = await checkPromotionRule(c, body);
    if (error) return c.json({ error }, 400);

    const id = await c.get("db").transaction(async tx => {
      const [last] = await tx
        .select({ position: max(core_role_promotion_rules.position) })
        .from(core_role_promotion_rules);
      const [row] = await tx
        .insert(core_role_promotion_rules)
        .values({ ...body, position: (last?.position ?? -1) + 1 })
        .returning({ id: core_role_promotion_rules.id });
      if (!row) throw new Error("Inserting a promotion rule returned no row.");
      await writeAuditLog(
        c,
        {
          action: "role_promotion.created",
          target: { id: row.id, label: body.name, type: TARGET },
        },
        tx,
      );

      return row.id;
    });
    await c.get("events").emit(rolePromotionRuleCreatedEvent, { ruleId: id });

    return c.json({ id }, 201);
  },
});

export const updatePromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "put",
    path: "/{id}",
    description:
      "Edit a promotion rule. Members it already promoted keep their roles (Admin only)",
    request: {
      params: zodRuleIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: zodPromotionRuleInput } },
      },
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Rule updated"),
      404: json(errorSchema, "Rule not found"),
      ...errors,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const error = await checkPromotionRule(c, body);
    if (error) return c.json({ error }, 400);

    const found = await c.get("db").transaction(async tx => {
      const [existing] = await tx
        .select()
        .from(core_role_promotion_rules)
        .where(eq(core_role_promotion_rules.id, id))
        .for("update")
        .limit(1);
      if (!existing) return false;
      await tx
        .update(core_role_promotion_rules)
        .set(body)
        .where(eq(core_role_promotion_rules.id, id));
      await writeAuditLog(
        c,
        {
          action: "role_promotion.updated",
          changes: auditDiff({
            after: { ...body, conditions: JSON.stringify(body.conditions) },
            before: {
              ...existing,
              conditions: JSON.stringify(existing.conditions),
            },
            include: Object.keys(body) as (keyof typeof existing)[],
          }),
          target: { id, label: body.name, type: TARGET },
        },
        tx,
      );

      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    await c.get("events").emit(rolePromotionRuleUpdatedEvent, { ruleId: id });

    return c.json({ id }, 200);
  },
});

export const deletePromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a promotion rule. Roles it gave stay; temporary ones run out as planned (Admin only)",
    request: { params: zodRuleIdParams },
    responses: {
      200: json(z.object({ id: z.number() }), "Rule deleted"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Rule not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const found = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .delete(core_role_promotion_rules)
        .where(eq(core_role_promotion_rules.id, id))
        .returning({ name: core_role_promotion_rules.name });
      if (!row) return false;
      await writeAuditLog(
        c,
        {
          action: "role_promotion.deleted",
          target: { id, label: row.name, type: TARGET },
        },
        tx,
      );

      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    await c.get("events").emit(rolePromotionRuleDeletedEvent, { ruleId: id });

    return c.json({ id }, 200);
  },
});

export const reorderPromotionRulesAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "put",
    path: "/reorder",
    description: "Set the order promotion rules run in (Admin only)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              ids: z.array(z.number().int().positive()).min(1).max(500),
            }),
          },
        },
      },
    },
    responses: {
      200: json(z.object({ ids: z.array(z.number()) }), "Rules reordered"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");
    await c.get("db").transaction(async tx => {
      const positions = new Map(
        ids.map((id, position) => [id, position] as const),
      );
      const cases = [...positions].map(
        ([id, position]) => sql`when ${id} then ${position}::integer`,
      );
      await tx
        .update(core_role_promotion_rules)
        .set({
          position: sql`case ${core_role_promotion_rules.id} ${sql.join(cases, sql` `)} end`,
        })
        .where(inArray(core_role_promotion_rules.id, ids));
      await writeAuditLog(
        c,
        {
          action: "role_promotion.reordered",
          metadata: { ids },
          target: { id: null, label: "order", type: TARGET },
        },
        tx,
      );
    });
    for (const ruleId of ids) {
      await c.get("events").emit(rolePromotionRuleUpdatedEvent, { ruleId });
    }

    return c.json({ ids }, 200);
  },
});
