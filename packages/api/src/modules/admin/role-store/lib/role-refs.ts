import type { Context } from "hono";

import { inArray } from "drizzle-orm";

import { core_roles } from "@/database/roles";
import { resolveRoleNames } from "@/lib/resolve-role-names";

/** Names and colors of a set of roles, as `{ id, name, color }` refs. */
export const loadRoleRefs = async (c: Context, roleIds: number[]) => {
  const ids = [...new Set(roleIds)];
  const [names, colors] = await Promise.all([
    resolveRoleNames(c, ids),
    ids.length
      ? c
          .get("db")
          .select({ color: core_roles.color, id: core_roles.id })
          .from(core_roles)
          .where(inArray(core_roles.id, ids))
      : Promise.resolve([] as { color: null | string; id: number }[]),
  ]);
  const colorOf = new Map(colors.map(row => [row.id, row.color]));

  return (id: number) => ({
    color: colorOf.get(id) ?? null,
    id,
    name: names.get(id) ?? [],
  });
};
