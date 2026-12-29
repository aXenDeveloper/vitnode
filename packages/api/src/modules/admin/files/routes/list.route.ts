import { and, eq, isNull } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { contentPrivateAdminFileUrl } from "@/content/access/server/files";
import { core_files } from "@/database/files";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import {
  listedFile,
  listedFileColumns,
  listFilesRequest,
} from "@/lib/api/file-contracts";
import { parseImageDimensions } from "@/lib/api/upload";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { withPagination, zodPaginationPageInfo } from "@/lib/with-pagination";
import { json } from "@/modules/openapi";

import { roleReferenceSchema } from "../../roles/lib/role-reference";

export const listFilesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canView,
  route: {
    method: "get",
    description: "List uploaded files stored in core_files (Admin only).",
    path: "/",
    request: listFilesRequest,
    responses: {
      200: json(
        z.object({
          edges: z.array(
            listedFile.extend({
              // The uploader, or `null` when uploaded anonymously or the
              // user has since been removed. `role.name` carries every
              // translation; the frontend resolves the active locale.
              user: z
                .object({
                  id: z.number(),
                  name: z.string(),
                  nameCode: z.string(),
                  role: roleReferenceSchema,
                })
                .nullable(),
            }),
          ),
          pageInfo: zodPaginationPageInfo,
        }),
        "List of uploaded files",
      ),
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const hasAdapter = !!c.get("core").storage?.adapter;
    const storage = c.get("storage");

    const data = await withPagination({
      params: { query },
      c,
      primaryCursor: core_files.id,
      search: [core_files.name],
      where: and(
        isNull(core_files.mediaTrashedAt),
        isNull(core_files.mediaVersionOf),
      ),
      query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            ...listedFileColumns,
            userId: core_files.userId,
            userName: core_users.name,
            userNameCode: core_users.nameCode,
            userRoleId: core_users.roleId,
            userRoleColor: core_roles.color,
            userRolePrefix: core_roles.prefix,
          })
          .from(core_files)
          .leftJoin(core_users, eq(core_users.id, core_files.userId))
          .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table: core_files,
      orderBy: {
        column: query.orderBy
          ? core_files[query.orderBy]
          : core_files.createdAt,
        order: query.order ?? "desc",
      },
    });

    const roleNames = await resolveRoleNames(
      c,
      data.edges
        .map(edge => edge.userRoleId)
        .filter((id): id is number => id != null),
    );

    return c.json({
      ...data,
      edges: data.edges.map(
        ({
          key,
          visibility,
          userId,
          userName,
          userNameCode,
          userRoleId,
          userRoleColor,
          userRolePrefix,
          ...file
        }) => ({
          ...file,
          // A private file has no public address: the list shows it through the
          // session's own download route.
          url: hasAdapter
            ? visibility === "private"
              ? contentPrivateAdminFileUrl(file.id)
              : storage.getUrl(key)
            : null,
          dimensions: parseImageDimensions(file.metadata),
          user:
            userId != null && userName != null
              ? {
                  id: userId,
                  name: userName,
                  nameCode: userNameCode ?? "",
                  role: {
                    id: userRoleId ?? 0,
                    color: userRoleColor ?? null,
                    prefix: userRolePrefix ?? null,
                    name:
                      userRoleId != null
                        ? (roleNames.get(userRoleId) ?? [])
                        : [],
                  },
                }
              : null,
        }),
      ),
    });
  },
});
