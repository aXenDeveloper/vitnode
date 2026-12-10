import { z } from "@hono/zod-openapi";
import { and, asc, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_users_role_grants } from "@/database/users";
import {
  ROLE_GRANT_SLOTS,
  ROLE_GRANT_SOURCES,
} from "@/lib/shared/role-automation";
import { loadRoleRefs } from "@/modules/admin/role-store/lib/role-refs";
import { json } from "@/modules/moderation/moderation.schema";

const zodRole = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

export const myMembershipsRoute = buildRoute({
  route: {
    method: "get",
    path: "/memberships",
    description:
      "The current member's temporary roles: when each ends and which role comes back",
    responses: {
      200: json(
        z.object({
          grants: z.array(
            z.object({
              expiresAt: z.date().nullable(),
              id: z.number(),
              previousRole: zodRole.nullable(),
              role: zodRole,
              slot: z.enum(ROLE_GRANT_SLOTS),
              source: z.enum(ROLE_GRANT_SOURCES),
              startsAt: z.date(),
            }),
          ),
        }),
        "Memberships",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Unauthorized" });
    const rows = await c
      .get("db")
      .select({
        expiresAt: core_users_role_grants.expiresAt,
        id: core_users_role_grants.id,
        previousRoleId: core_users_role_grants.previousRoleId,
        roleId: core_users_role_grants.roleId,
        slot: core_users_role_grants.slot,
        source: core_users_role_grants.source,
        startsAt: core_users_role_grants.startsAt,
      })
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.userId, user.id),
          isNull(core_users_role_grants.endedAt),
        ),
      )
      .orderBy(asc(core_users_role_grants.expiresAt));
    const roleRef = await loadRoleRefs(
      c,
      rows.flatMap(row =>
        row.previousRoleId === null
          ? [row.roleId]
          : [row.roleId, row.previousRoleId],
      ),
    );

    return c.json(
      {
        grants: rows.map(row => ({
          expiresAt: row.expiresAt,
          id: row.id,
          previousRole:
            row.previousRoleId === null ? null : roleRef(row.previousRoleId),
          role: roleRef(row.roleId),
          slot: row.slot,
          source: row.source,
          startsAt: row.startsAt,
        })),
      },
      200,
    );
  },
});
