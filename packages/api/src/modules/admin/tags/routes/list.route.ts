import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { listContentTagsAdmin } from "@/content/tags/server/vocabulary";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { json } from "@/modules/moderation/moderation.schema";

import {
  ADMIN_TAGS_PAGE_SIZE,
  adminTagsListQuery,
  adminTagsListSchema,
} from "../tags.schema";

export const listTagsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "One page of the tag vocabulary (Admin only): by label, or newest first for `status=pending` (members' suggestions). Each tag has how many records carry it, its old slugs, whether it is recommended, the roles that may add it, who suggested it and, for a merged tag, its target and the associations still moving. `pending` counts the suggestions waiting, whatever the filter.",
    request: { query: adminTagsListQuery },
    responses: {
      200: json(adminTagsListSchema, "Tags"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { page = 1, search, status = "active" } = c.req.valid("query");
    const db = c.get("db");
    const { pending, tags, total } = await listContentTagsAdmin(db, {
      page,
      pageSize: ADMIN_TAGS_PAGE_SIZE,
      search: search === "" ? undefined : search,
      status,
    });

    const roleIds = [...new Set(tags.flatMap(tag => tag.roleIds ?? []))];
    const userIds = [
      ...new Set(
        tags.flatMap(tag =>
          tag.status === "pending" && tag.createdBy !== null
            ? [tag.createdBy]
            : [],
        ),
      ),
    ];
    const readRoles = async () =>
      roleIds.length === 0
        ? []
        : await db
            .select({
              color: core_roles.color,
              id: core_roles.id,
              prefix: core_roles.prefix,
            })
            .from(core_roles)
            .where(inArray(core_roles.id, roleIds));
    const readUsers = async () =>
      userIds.length === 0
        ? []
        : await db
            .select({
              id: core_users.id,
              name: core_users.name,
              nameCode: core_users.nameCode,
            })
            .from(core_users)
            .where(inArray(core_users.id, userIds));
    const [roles, names, users] = await Promise.all([
      readRoles(),
      resolveRoleNames(c, roleIds),
      readUsers(),
    ]);
    const roleOf = new Map(
      roles.map(role => [role.id, { ...role, name: names.get(role.id) ?? [] }]),
    );
    const userOf = new Map(users.map(user => [user.id, user]));

    return c.json(
      {
        page,
        pageSize: ADMIN_TAGS_PAGE_SIZE,
        pending,
        tags: tags.map(({ createdBy, roleIds: allowed, ...tag }) => ({
          ...tag,
          // A deleted role is left out; the tag stays restricted to the rest.
          roles:
            allowed === null
              ? null
              : allowed.flatMap(id => roleOf.get(id) ?? []),
          suggestedBy:
            tag.status === "pending" && createdBy !== null
              ? (userOf.get(createdBy) ?? null)
              : null,
        })),
        total,
      },
      200,
    );
  },
});
