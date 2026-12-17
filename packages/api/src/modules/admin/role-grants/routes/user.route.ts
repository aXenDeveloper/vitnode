import { z } from "@hono/zod-openapi";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users_role_grants } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/moderation/moderation.schema";

import { selectGrantRows, toGrantResponses } from "../lib/grant-rows";
import { zodRoleGrant } from "../role-grants.schema";

const RECENT_ENDED = 5;

export const userRoleGrantsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canView,
  route: {
    method: "get",
    path: "/user/{userId}",
    description:
      "One member's running temporary roles and the last few that ended, for the user page (Admin only)",
    request: {
      params: z.object({
        userId: z.coerce.number().int().positive().openapi({ example: 1 }),
      }),
    },
    responses: {
      200: json(
        z.object({
          active: z.array(zodRoleGrant),
          ended: z.array(zodRoleGrant),
        }),
        "The member's temporary roles",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { userId } = c.req.valid("param");
    const db = c.get("db");
    const [active, ended] = await Promise.all([
      selectGrantRows(db)
        .where(
          and(
            eq(core_users_role_grants.userId, userId),
            isNull(core_users_role_grants.endedAt),
          ),
        )
        .orderBy(asc(core_users_role_grants.expiresAt)),
      selectGrantRows(db)
        .where(
          and(
            eq(core_users_role_grants.userId, userId),
            isNotNull(core_users_role_grants.endedAt),
          ),
        )
        .orderBy(desc(core_users_role_grants.endedAt))
        .limit(RECENT_ENDED),
    ]);

    return c.json(
      {
        active: await toGrantResponses(c, active),
        ended: await toGrantResponses(c, ended),
      },
      200,
    );
  },
});
