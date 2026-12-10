import { z } from "@hono/zod-openapi";
import { asc, count, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_role_promotion_applications,
  core_role_promotion_rules,
} from "@/database/role-automation";
import { core_roles } from "@/database/roles";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { toPromotionRule } from "@/lib/role-promotions/engine";
import { json } from "@/modules/moderation/moderation.schema";

import { zodPromotionRule } from "../role-promotions.schema";

export const listPromotionRulesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canManagePromotions,
  route: {
    method: "get",
    path: "/list",
    description: "Every promotion rule, in the order they run (Admin only)",
    responses: {
      200: json(
        z.object({ rules: z.array(zodPromotionRule) }),
        "Promotion rules",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const db = c.get("db");
    const rows = await db
      .select()
      .from(core_role_promotion_rules)
      .orderBy(
        asc(core_role_promotion_rules.position),
        asc(core_role_promotion_rules.id),
      );
    const ruleIds = rows.map(row => row.id);
    const roleIds = [...new Set(rows.map(row => row.roleId))];
    const [counts, names, colors] = await Promise.all([
      ruleIds.length
        ? db
            .select({
              ruleId: core_role_promotion_applications.ruleId,
              total: count(),
            })
            .from(core_role_promotion_applications)
            .where(inArray(core_role_promotion_applications.ruleId, ruleIds))
            .groupBy(core_role_promotion_applications.ruleId)
        : Promise.resolve([] as { ruleId: number; total: number }[]),
      resolveRoleNames(c, roleIds),
      roleIds.length
        ? db
            .select({ color: core_roles.color, id: core_roles.id })
            .from(core_roles)
            .where(inArray(core_roles.id, roleIds))
        : Promise.resolve([] as { color: null | string; id: number }[]),
    ]);
    const countOf = new Map(counts.map(row => [row.ruleId, row.total]));
    const colorOf = new Map(colors.map(row => [row.id, row.color]));

    return c.json(
      {
        rules: rows.map(row => ({
          ...toPromotionRule(row),
          appliedCount: countOf.get(row.id) ?? 0,
          createdAt: row.createdAt,
          lastRunAt: row.lastRunAt,
          position: row.position,
          role: {
            color: colorOf.get(row.roleId) ?? null,
            id: row.roleId,
            name: names.get(row.roleId) ?? [],
          },
          updatedAt: row.updatedAt,
        })),
      },
      200,
    );
  },
});
