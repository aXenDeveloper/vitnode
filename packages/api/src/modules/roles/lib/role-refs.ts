import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { inArray } from "drizzle-orm";

import { core_roles } from "@/database/roles";
import { resolveRoleNames } from "@/lib/resolve-role-names";

/** What {@link loadRoleRefs} resolves a role id to. */
export const zodRoleRef = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

/** Names and colors of a set of roles, as `{ id, name, color }` refs. */
export const loadRoleRefs = async (c: Context, roleIds: number[]) => {
  const ids = [...new Set(roleIds)];
  const [names, colors] = await Promise.all([
    resolveRoleNames(c, ids),
    c
      .get("db")
      .select({ color: core_roles.color, id: core_roles.id })
      .from(core_roles)
      .where(inArray(core_roles.id, ids)),
  ]);
  const colorOf = new Map(colors.map(row => [row.id, row.color]));

  return (id: number) => ({
    color: colorOf.get(id) ?? null,
    id,
    name: names.get(id) ?? [],
  });
};
