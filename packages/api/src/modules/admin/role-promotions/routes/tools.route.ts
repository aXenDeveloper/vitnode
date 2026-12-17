import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import {
  core_role_promotion_applications,
  core_role_promotion_rules,
} from "@/database/role-automation";
import { core_users, core_users_role_grants } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  checkPromotionRule,
  explainPromotionRule,
  previewPromotionRule,
  PROMOTION_BATCH_SIZE,
  runPromotionRule,
  toPromotionRule,
} from "@/lib/role-promotions/engine";
import { storageUrlOf } from "@/lib/storage-url";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { zodGrantUser } from "@/modules/admin/role-grants/role-grants.schema";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import {
  zodPromotionHistoryItem,
  zodPromotionRuleInput,
  zodRuleIdParams,
} from "../role-promotions.schema";

const permission = coreStaffPermissions.admin.roles.canManagePromotions;

const draftBody = z.object({
  id: z.number().int().positive().optional(),
  rule: zodPromotionRuleInput,
});

export const previewPromotionRuleAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/preview",
    description:
      "How many members a draft rule matches and would change right now, with a sample of those who match (Admin only)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: draftBody.extend({
              // The editor counts members before a role is picked.
              rule: zodPromotionRuleInput.extend({
                roleId: zodPromotionRuleInput.shape.roleId.nullable(),
              }),
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          changing: z.number(),
          matching: z.number(),
          sample: z.array(zodGrantUser),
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
    description: `Run one rule now for up to ${PROMOTION_BATCH_SIZE} members, enabled or not (Admin only)`,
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
    description:
      "The members a rule applied to, newest first, in pages (Admin only)",
    request: { params: zodRuleIdParams, query: zodPaginationQuery },
    responses: {
      200: json(
        z.object({
          edges: z.array(zodPromotionHistoryItem),
          pageInfo: zodPaginationPageInfo,
        }),
        "History",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const table = core_role_promotion_applications;
    const { edges, pageInfo } = await withPagination({
      c,
      params: { query: c.req.valid("query") },
      table,
      // Unique within one rule, which is all this list ever shows.
      primaryCursor: table.userId,
      orderBy: { column: table.appliedAt, order: "desc" },
      where: eq(table.ruleId, id),
      query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            appliedAt: table.appliedAt,
            avatarColor: core_users.avatarColor,
            avatarKey: core_files.key,
            endedAt: core_users_role_grants.endedAt,
            expiresAt: core_users_role_grants.expiresAt,
            grantId: table.grantId,
            name: core_users.name,
            nameCode: core_users.nameCode,
            userId: table.userId,
          })
          .from(table)
          .innerJoin(core_users, eq(core_users.id, table.userId))
          .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
          .leftJoin(
            core_users_role_grants,
            eq(core_users_role_grants.id, table.grantId),
          )
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
    });

    return c.json(
      {
        edges: edges.map(row => ({
          appliedAt: row.appliedAt,
          endedAt: row.endedAt,
          expiresAt: row.expiresAt,
          grantId: row.grantId,
          user: {
            avatarColor: row.avatarColor,
            avatarUrl: storageUrlOf(c, row.avatarKey),
            id: row.userId,
            name: row.name,
            nameCode: row.nameCode,
          },
        })),
        pageInfo,
      },
      200,
    );
  },
});
