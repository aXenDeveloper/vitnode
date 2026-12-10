import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_role_package_purchases } from "@/database/role-automation";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { ROLE_PURCHASE_STATUSES } from "@/lib/shared/role-automation";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { json } from "@/modules/moderation/moderation.schema";

import { loadRoleRefs } from "../lib/role-refs";
import { zodRolePurchase } from "../role-store.schema";

export const listRolePurchasesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canManageStore,
  route: {
    method: "get",
    path: "/purchases",
    description: "Role store purchases, newest first (Admin only)",
    request: {
      query: zodPaginationQuery.extend({
        status: z.enum(ROLE_PURCHASE_STATUSES).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          edges: z.array(zodRolePurchase),
          pageInfo: zodPaginationPageInfo,
        }),
        "Purchases",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const table = core_role_package_purchases;
    const data = await withPagination({
      c,
      params: { query },
      table,
      primaryCursor: table.id,
      orderBy: { column: table.createdAt, order: "desc" },
      where:
        query.status === undefined ? undefined : eq(table.status, query.status),
      query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            amount: table.amount,
            avatarColor: core_users.avatarColor,
            createdAt: table.createdAt,
            currency: table.currency,
            durationDays: table.durationDays,
            fulfilledAt: table.fulfilledAt,
            grantId: table.grantId,
            id: table.id,
            packageId: table.packageId,
            providerId: table.providerId,
            roleId: table.roleId,
            slot: table.slot,
            status: table.status,
            userId: core_users.id,
            userName: core_users.name,
            userNameCode: core_users.nameCode,
          })
          .from(table)
          .innerJoin(core_users, eq(core_users.id, table.userId))
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
    });
    const roleRef = await loadRoleRefs(
      c,
      data.edges.flatMap(row => (row.roleId === null ? [] : [row.roleId])),
    );

    return c.json(
      {
        edges: data.edges.map(row => ({
          amount: row.amount,
          createdAt: row.createdAt,
          currency: row.currency,
          durationDays: row.durationDays,
          fulfilledAt: row.fulfilledAt,
          grantId: row.grantId,
          id: row.id,
          packageId: row.packageId,
          providerId: row.providerId,
          role: row.roleId === null ? null : roleRef(row.roleId),
          slot: row.slot,
          status: row.status,
          user: {
            avatarColor: row.avatarColor,
            id: row.userId,
            name: row.userName,
            nameCode: row.userNameCode,
          },
        })),
        pageInfo: data.pageInfo,
      },
      200,
    );
  },
});
