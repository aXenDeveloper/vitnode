import { z } from "@hono/zod-openapi";
import { and, eq, gt, ilike, isNotNull, isNull, lte, or } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users, core_users_role_grants } from "@/database/users";
import { containsLikePattern } from "@/lib/api/like-pattern";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  ROLE_GRANT_EXPIRING_DAYS,
  ROLE_GRANT_SOURCES,
  ROLE_GRANT_STATUSES,
} from "@/lib/shared/role-automation";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { json } from "@/modules/moderation/moderation.schema";

import {
  grantAvatarFile,
  grantCreatedBy,
  grantRowSelection,
  toGrantResponses,
} from "../lib/grant-rows";
import { zodRoleGrant } from "../role-grants.schema";

const DAY_MS = 24 * 60 * 60 * 1000;

export const listRoleGrantsAdminRoute = buildRoute({
  adminStaffPermission:
    coreStaffPermissions.admin.roles.canManageTemporaryRoles,
  route: {
    method: "get",
    path: "/list",
    description:
      "Temporary roles of every member: running, expiring soon or ended (Admin only)",
    request: {
      query: zodPaginationQuery.extend({
        order: z.enum(["asc", "desc"]).optional(),
        orderBy: z.enum(["expiresAt", "createdAt"]).optional(),
        roleId: z.coerce.number().int().positive().optional(),
        search: z.string().max(255).optional(),
        source: z.enum(ROLE_GRANT_SOURCES).optional(),
        status: z.enum(ROLE_GRANT_STATUSES).optional(),
        userId: z.coerce.number().int().positive().optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          edges: z.array(zodRoleGrant),
          pageInfo: zodPaginationPageInfo,
        }),
        "Temporary roles",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const table = core_users_role_grants;
    const now = new Date();
    const status = query.status ?? "active";
    const search = query.search?.trim();

    const statusWhere =
      status === "ended"
        ? isNotNull(table.endedAt)
        : status === "expiring"
          ? and(
              isNull(table.endedAt),
              lte(
                table.expiresAt,
                new Date(now.getTime() + ROLE_GRANT_EXPIRING_DAYS * DAY_MS),
              ),
            )
          : and(
              isNull(table.endedAt),
              or(isNull(table.expiresAt), gt(table.expiresAt, now)),
            );

    const data = await withPagination({
      c,
      params: { query },
      table,
      primaryCursor: table.id,
      orderBy: {
        column:
          query.orderBy === "createdAt"
            ? table.createdAt
            : status === "ended" && !query.orderBy
              ? table.endedAt
              : table.expiresAt,
        order: query.order ?? (status === "ended" ? "desc" : "asc"),
      },
      where: and(
        statusWhere,
        query.roleId === undefined ? undefined : eq(table.roleId, query.roleId),
        query.source === undefined ? undefined : eq(table.source, query.source),
        query.userId === undefined ? undefined : eq(table.userId, query.userId),
        search
          ? or(
              ilike(core_users.name, containsLikePattern(search)),
              ilike(core_users.email, containsLikePattern(search)),
            )
          : undefined,
      ),
      query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
        await c
          .get("db")
          .select({ ...grantRowSelection, ...cursorSelection })
          .from(table)
          .innerJoin(core_users, eq(core_users.id, table.userId))
          .leftJoin(
            grantAvatarFile,
            eq(grantAvatarFile.id, core_users.avatarId),
          )
          .leftJoin(grantCreatedBy, eq(grantCreatedBy.id, table.createdById))
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
    });

    return c.json(
      {
        edges: await toGrantResponses(c, data.edges),
        pageInfo: data.pageInfo,
      },
      200,
    );
  },
});
