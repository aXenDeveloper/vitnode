import { z } from "@hono/zod-openapi";
import { and, asc, desc, eq, exists, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { buildRoute } from "@/builders";
import { core_users_deletions } from "@/database/account-deletions";
import { core_files } from "@/database/files";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { OPEN_ACCOUNT_DELETION_STATUSES } from "@/lib/account-deletion/requests";
import { findHeldUserIds } from "@/lib/account-holds/holds";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { storageUrlOf } from "@/lib/storage-url";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { json } from "@/modules/openapi";

import { roleReferenceSchema } from "../../roles/lib/role-reference";

const avatarFile = alias(core_files, "user_avatar_file");

export const listUsersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canView,
  route: {
    method: "get",
    description: "Get list of all users",
    path: "/list",
    request: {
      query: zodPaginationQuery.extend({
        order: z.enum(["asc", "desc"]).optional(),
        orderBy: z.enum(["name", "createdAt"]).optional(),
        roleId: z.string().optional(),
        search: z.string().optional(),
        /** Comma-separated: `pending`, `failed` - members with such an open deletion request. */
        deletion: z.string().optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          edges: z.array(
            z.object({
              id: z.number(),
              name: z.string(),
              email: z.string(),
              nameCode: z.string(),
              createdAt: z.date(),
              newsletter: z.boolean(),
              avatarColor: z.string(),
              avatarUrl: z.string().nullable(),
              emailVerified: z.boolean(),
              roleId: z.number(),
              role: roleReferenceSchema,
              secondaryRoles: z.array(roleReferenceSchema),
              birthday: z.date().nullable(),
              language: z.string(),
              /** The open deletion request, if any. */
              deletion: z
                .object({
                  scheduledAt: z.date(),
                  status: z.enum(OPEN_ACCOUNT_DELETION_STATUSES),
                })
                .nullable(),
              /** An account hold keeps the user from signing in. */
              isHeld: z.boolean(),
            }),
          ),
          pageInfo: zodPaginationPageInfo,
        }),
        "List of users",
      ),
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const roleIds = (query.roleId?.split(",") ?? [])
      .filter(Boolean)
      .map(id => Number(id))
      .filter(id => !Number.isNaN(id));
    const deletionStatuses = (query.deletion?.split(",") ?? []).filter(
      (status): status is (typeof OPEN_ACCOUNT_DELETION_STATUSES)[number] =>
        (OPEN_ACCOUNT_DELETION_STATUSES as readonly string[]).includes(status),
    );
    // Only pending requests are unique. Select one open request per user
    // before joining, so failed attempts cannot multiply rows or split the
    // status and scheduled time across two different requests.
    const requests = core_users_deletions;
    const openDeletion = c
      .get("db")
      .selectDistinctOn([requests.userId], {
        userId: requests.userId,
        status: requests.status,
        scheduledAt: requests.scheduledAt,
      })
      .from(requests)
      .where(inArray(requests.status, OPEN_ACCOUNT_DELETION_STATUSES))
      .orderBy(
        asc(requests.userId),
        desc(requests.createdAt),
        desc(requests.id),
      )
      .as("open_deletion");
    const data = await withPagination({
      params: {
        query,
      },
      search: [core_users.name, core_users.email, core_users.nameCode],
      where: and(
        roleIds.length ? inArray(core_users.roleId, roleIds) : undefined,
        deletionStatuses.length
          ? exists(
              c
                .get("db")
                .select({ one: sql`1` })
                .from(core_users_deletions)
                .where(
                  and(
                    eq(core_users_deletions.userId, core_users.id),
                    inArray(core_users_deletions.status, deletionStatuses),
                  ),
                ),
            )
          : undefined,
      ),
      primaryCursor: core_users.id,
      query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            id: core_users.id,
            name: core_users.name,
            email: core_users.email,
            nameCode: core_users.nameCode,
            createdAt: core_users.createdAt,
            newsletter: core_users.newsletter,
            avatarColor: core_users.avatarColor,
            emailVerified: core_users.emailVerified,
            roleId: core_users.roleId,
            roleColor: core_roles.color,
            rolePrefix: core_roles.prefix,
            birthday: core_users.birthday,
            language: core_users.language,
            avatarKey: avatarFile.key,
            deletionStatus: openDeletion.status,
            deletionScheduledAt: openDeletion.scheduledAt,
          })
          .from(core_users)
          .leftJoin(openDeletion, eq(openDeletion.userId, core_users.id))
          .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
          .leftJoin(avatarFile, eq(avatarFile.id, core_users.avatarId))
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table: core_users,
      orderBy: {
        column: query.orderBy
          ? core_users[query.orderBy]
          : core_users.createdAt,
        order: query.order ?? "desc",
      },
      c,
    });

    // Secondary roles are a user<->role join, so collect every assignment for
    // the listed users in a single query (with the role color alongside).
    const userIds = data.edges.map(user => user.id);
    const fetchSecondaryRoles = async () =>
      userIds.length
        ? await c
            .get("db")
            .select({
              userId: core_users_secondary_roles.userId,
              roleId: core_users_secondary_roles.roleId,
              roleColor: core_roles.color,
              rolePrefix: core_roles.prefix,
            })
            .from(core_users_secondary_roles)
            .innerJoin(
              core_roles,
              eq(core_roles.id, core_users_secondary_roles.roleId),
            )
            .where(inArray(core_users_secondary_roles.userId, userIds))
        : [];
    const [heldUserIds, secondaryRoleRows] = await Promise.all([
      findHeldUserIds(c, userIds),
      fetchSecondaryRoles(),
    ]);

    const secondaryByUser = Map.groupBy(secondaryRoleRows, row => row.userId);

    // Role names live in `core_languages_words`, so resolve the translations for
    // every role referenced by the listed users (primary and secondary) at once.
    const roleNames = await resolveRoleNames(c, [
      ...data.edges.map(user => user.roleId),
      ...secondaryRoleRows.map(row => row.roleId),
    ]);

    return c.json({
      pageInfo: data.pageInfo,
      edges: data.edges.map(
        ({
          avatarKey,
          deletionScheduledAt,
          deletionStatus,
          roleColor,
          rolePrefix,
          ...user
        }) => ({
          ...user,
          deletion:
            deletionScheduledAt &&
            (deletionStatus === "pending" || deletionStatus === "failed")
              ? { scheduledAt: deletionScheduledAt, status: deletionStatus }
              : null,
          avatarUrl: storageUrlOf(c, avatarKey),
          isHeld: heldUserIds.has(user.id),
          role: {
            id: user.roleId,
            color: roleColor,
            prefix: rolePrefix,
            name: roleNames.get(user.roleId) ?? [],
          },
          secondaryRoles: (secondaryByUser.get(user.id) ?? []).map(row => ({
            id: row.roleId,
            color: row.roleColor,
            prefix: row.rolePrefix,
            name: roleNames.get(row.roleId) ?? [],
          })),
        }),
      ),
    });
  },
});
