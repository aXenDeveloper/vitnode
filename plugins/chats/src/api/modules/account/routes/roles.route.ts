import { z } from "@hono/zod-openapi";
import { core_roles } from "@vitnode/api/database/roles";
import { resolveRoleNames } from "@vitnode/api/lib/resolve-role-names";
import { asc, eq } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { requireViewer } from "@/api/lib/viewer";

const MAX_ROLES = 100;

const zodAudienceRoles = z.object({
  roles: z.array(
    z.object({
      color: z.string().nullable(),
      id: z.number().int(),
      name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
    }),
  ),
});

export const audienceRolesRoute = buildRoute({
  route: {
    method: "get",
    path: "/roles",
    description:
      "The roles members can pick in “Who can message me”, by name and color as profiles show them",
    responses: { ...REFUSALS, 200: json(zodAudienceRoles, "The roles") },
  },
  handler: async c => {
    await requireViewer(c);
    const roles = await c
      .get("db")
      .select({ color: core_roles.color, id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.guest, false))
      .orderBy(asc(core_roles.id))
      .limit(MAX_ROLES);
    const names = await resolveRoleNames(
      c,
      roles.map(role => role.id),
    );

    return c.json(
      {
        roles: roles.map(role => ({ ...role, name: names.get(role.id) ?? [] })),
      },
      200,
      PRIVATE,
    );
  },
});
