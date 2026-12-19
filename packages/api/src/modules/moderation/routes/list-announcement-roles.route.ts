import { z } from "@hono/zod-openapi";
import { asc, eq, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_roles } from "@/database/roles";
import { requireAnnouncementActor } from "@/lib/announcements/access";
import { resolveRoleNames } from "@/lib/resolve-role-names";

import { json } from "../moderation.schema";

const roleOptionSchema = z.object({
  id: z.number(),
  color: z.string().nullable(),
  prefix: z.string().nullable(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

export const listAnnouncementRolesRoute = buildRoute({
  route: {
    method: "get",
    path: "/announcements/roles",
    description:
      "Roles an announcement audience can be limited to, matched by name in any language, or the given ids. Guests are an audience of their own",
    request: {
      query: z.object({
        search: z.string().trim().max(100).optional(),
        ids: z
          .string()
          .regex(/^\d+(,\d+){0,49}$/)
          .optional(),
      }),
    },
    responses: {
      200: json(z.object({ items: z.array(roleOptionSchema) }), "Roles"),
      401: { description: "Sign in first" },
      403: { description: "No announcement permission" },
    },
  },
  handler: async c => {
    await requireAnnouncementActor(c);
    const { ids, search } = c.req.valid("query");
    const rows = await c
      .get("db")
      .select({
        color: core_roles.color,
        id: core_roles.id,
        prefix: core_roles.prefix,
      })
      .from(core_roles)
      .where(
        ids
          ? inArray(core_roles.id, ids.split(",").map(Number))
          : eq(core_roles.guest, false),
      )
      .orderBy(asc(core_roles.id))
      .limit(200);
    const names = await resolveRoleNames(
      c,
      rows.map(row => row.id),
    );
    const needle = search?.toLowerCase();
    const items = rows
      .map(row => ({
        ...row,
        name: (names.get(row.id) ?? []).map(({ languageCode, name }) => ({
          languageCode,
          name,
        })),
      }))
      .filter(
        role =>
          !needle ||
          role.name.some(item => item.name.toLowerCase().includes(needle)),
      )
      .slice(0, 20);

    return c.json({ items }, 200);
  },
});
