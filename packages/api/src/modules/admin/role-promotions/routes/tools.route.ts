import { z } from "@hono/zod-openapi";
import { desc, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_role_promotion_applications,
  core_role_promotion_rules,
} from "@/database/role-automation";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  checkPromotionRule,
  explainPromotionRule,
  previewPromotionRule,
  runPromotionRule,
  toPromotionRule,
} from "@/lib/role-promotions/engine";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import {
  zodPromotionRuleInput,
  zodRuleIdParams,
} from "../role-promotions.schema";

const permission = coreStaffPermissions.admin.roles.canManagePromotions;

const draftBody = z.object({
  id: z.number().int().positive().optional(),
  rule: zodPromotionRuleInput,
});

const zodSampleUser = z.object({
  avatarColor: z.string(),
  id: z.number(),
  name: z.string(),
  nameCode: z.string(),
});

export const previewPromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/preview",
    description:
      "How many members a draft rule matches and would change right now, with a sample (Admin only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: draftBody } },
      },
    },
    responses: {
      200: json(
        z.object({
          changing: z.number(),
          matching: z.number(),
          sample: z.array(zodSampleUser),
        }),
        "Preview",
      ),
      400: json(errorSchema, "Invalid rule"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { id, rule } = c.req.valid("json");
    const error = await checkPromotionRule(c, rule);
    if (error) return c.json({ error }, 400);

    return c.json(await previewPromotionRule(c, { ...rule, id }), 200);
  },
});

export const explainPromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/explain",
    description:
      "Check a draft rule against one member, condition by condition (Admin only)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: draftBody.extend({
              userId: z.number().int().positive(),
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          actionNeeded: z.boolean(),
          alreadyApplied: z.boolean(),
          conditions: z.array(
            z.object({
              passed: z.boolean(),
              path: z.array(z.number()),
              value: z.union([z.number(), z.boolean()]).nullable(),
            }),
          ),
          inScope: z.boolean(),
          matches: z.boolean(),
          staff: z.boolean(),
          suspended: z.boolean(),
          wouldApply: z.boolean(),
        }),
        "Explanation",
      ),
      400: json(errorSchema, "Invalid rule"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "User not found"),
    },
  },
  handler: async c => {
    const { id, rule, userId } = c.req.valid("json");
    const error = await checkPromotionRule(c, rule);
    if (error) return c.json({ error }, 400);
    const result = await explainPromotionRule(c, { ...rule, id }, userId);
    if (!result) return c.json({ error: "user_not_found" }, 404);

    return c.json(result, 200);
  },
});

export const runPromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/{id}/run",
    description: `Run one rule now for up to 500 members, enabled or not (Admin only)`,
    request: { params: zodRuleIdParams },
    responses: {
      200: json(
        z.object({ applied: z.number(), reverted: z.number() }),
        "Rule ran",
      ),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Rule not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const [row] = await c
      .get("db")
      .select()
      .from(core_role_promotion_rules)
      .where(eq(core_role_promotion_rules.id, id))
      .limit(1);
    if (!row) return c.json({ error: "not_found" }, 404);

    const { applied, reverted } = await runPromotionRule(
      c,
      toPromotionRule(row),
    );

    return c.json({ applied, reverted }, 200);
  },
});

export const promotionRuleHistoryAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "get",
    path: "/{id}/history",
    description: "The members a rule applied to, newest first (Admin only)",
    request: { params: zodRuleIdParams },
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              appliedAt: z.date(),
              grantId: z.number().nullable(),
              user: zodSampleUser,
            }),
          ),
        }),
        "History",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const rows = await c
      .get("db")
      .select({
        appliedAt: core_role_promotion_applications.appliedAt,
        avatarColor: core_users.avatarColor,
        grantId: core_role_promotion_applications.grantId,
        id: core_users.id,
        name: core_users.name,
        nameCode: core_users.nameCode,
      })
      .from(core_role_promotion_applications)
      .innerJoin(
        core_users,
        eq(core_users.id, core_role_promotion_applications.userId),
      )
      .where(eq(core_role_promotion_applications.ruleId, id))
      .orderBy(desc(core_role_promotion_applications.appliedAt))
      .limit(50);

    return c.json(
      {
        items: rows.map(row => ({
          appliedAt: row.appliedAt,
          grantId: row.grantId,
          user: {
            avatarColor: row.avatarColor,
            id: row.id,
            name: row.name,
            nameCode: row.nameCode,
          },
        })),
      },
      200,
    );
  },
});
