import { z } from "@hono/zod-openapi";
import { asc, count, eq, inArray, lte, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import {
  core_role_promotion_applications,
  core_role_promotion_rules,
} from "@/database/role-automation";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { toPromotionRule } from "@/lib/role-promotions/engine";
import { flattenConditions } from "@/lib/shared/role-automation";
import { storageUrlOf } from "@/lib/storage-url";
import { json } from "@/modules/moderation/moderation.schema";

import { zodPromotionRule, zodRuleRole } from "../role-promotions.schema";

/** Faces shown next to a rule. */
const RECENT_MEMBERS = 3;

export const listPromotionRulesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canManagePromotions,
  route: {
    method: "get",
    path: "/list",
    description: "Every promotion rule, in the order they run (Admin only)",
    responses: {
      200: json(
        z.object({
          /** Every role the rules mention, so ids can show a name. */
          roles: z.array(zodRuleRole),
          rules: z.array(zodPromotionRule),
        }),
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
    if (!rows.length) return c.json({ roles: [], rules: [] }, 200);
    const roleIds = [
      ...new Set(
        rows.flatMap(row => [
          row.roleId,
          ...row.fromRoleIds,
          ...row.excludeRoleIds,
          ...flattenConditions(row.conditions).flatMap(({ value }) =>
            Array.isArray(value) ? value : [],
          ),
        ]),
      ),
    ];
    const applications = core_role_promotion_applications;
    const ranked = db
      .select({
        place:
          sql<number>`row_number() over (partition by ${applications.ruleId} order by ${applications.appliedAt} desc, ${applications.userId} desc)`.as(
            "place",
          ),
        ruleId: applications.ruleId,
        userId: applications.userId,
      })
      .from(applications)
      .as("ranked");
    const [counts, recent, names, roles] = await Promise.all([
      db
        .select({ ruleId: applications.ruleId, total: count() })
        .from(applications)
        .groupBy(applications.ruleId),
      db
        .select({
          avatarColor: core_users.avatarColor,
          avatarKey: core_files.key,
          id: core_users.id,
          name: core_users.name,
          nameCode: core_users.nameCode,
          ruleId: ranked.ruleId,
        })
        .from(ranked)
        .innerJoin(core_users, eq(core_users.id, ranked.userId))
        .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
        .where(lte(ranked.place, RECENT_MEMBERS))
        .orderBy(asc(ranked.place)),
      resolveRoleNames(c, roleIds),
      db
        .select({
          color: core_roles.color,
          id: core_roles.id,
          prefix: core_roles.prefix,
        })
        .from(core_roles)
        .where(inArray(core_roles.id, roleIds)),
    ]);
    const members = Map.groupBy(recent, member => member.ruleId);
    const countOf = new Map(counts.map(row => [row.ruleId, row.total]));

    return c.json(
      {
        roles: roles.map(role => ({ ...role, name: names.get(role.id) ?? [] })),
        rules: rows.map(row => ({
          ...toPromotionRule(row),
          appliedCount: countOf.get(row.id) ?? 0,
          createdAt: row.createdAt,
          lastRunAt: row.lastRunAt,
          position: row.position,
          recentMembers: (members.get(row.id) ?? []).map(
            ({ avatarKey, ruleId: _, ...member }) => ({
              ...member,
              avatarUrl: storageUrlOf(c, avatarKey),
            }),
          ),
          updatedAt: row.updatedAt,
        })),
      },
      200,
    );
  },
});
