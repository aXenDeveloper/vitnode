import type {
  RoleSettingDefinition,
  RoleSettingRef,
  RoleSettingValue,
} from "@vitnode/api/lib/role-settings";
import type { Context } from "hono";

import {
  core_users,
  core_users_secondary_roles,
} from "@vitnode/api/database/users";
import { getRoleSettingByRole } from "@vitnode/api/lib/get-role-setting";
import { combineRoleSettingValues } from "@vitnode/api/lib/role-settings";
import { eq, inArray } from "drizzle-orm";

import type { Db } from "./viewer";

import { contextOn } from "./request-context";

/**
 * What every asked member gets from all of their roles together, read live in a
 * fixed number of queries. Unknown accounts are missing.
 */
export const loadRoleValues = async <D extends RoleSettingDefinition>(
  c: Context,
  db: Db,
  ref: RoleSettingRef<D>,
  userIds: Iterable<null | number>,
): Promise<Map<number, RoleSettingValue<D>>> => {
  const ids = [...new Set(userIds)].filter(id => id !== null);
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: core_users.id,
      roleId: core_users.roleId,
      secondaryRoleId: core_users_secondary_roles.roleId,
    })
    .from(core_users)
    .leftJoin(
      core_users_secondary_roles,
      eq(core_users_secondary_roles.userId, core_users.id),
    )
    .where(inArray(core_users.id, ids));
  const rolesOf = new Map<number, Set<number>>();
  for (const row of rows) {
    const roles = rolesOf.get(row.id) ?? new Set([row.roleId]);
    if (row.secondaryRoleId !== null) roles.add(row.secondaryRoleId);
    rolesOf.set(row.id, roles);
  }
  const byRole = await getRoleSettingByRole(contextOn(c, db), ref, [
    ...new Set([...rolesOf.values()].flatMap(roles => [...roles])),
  ]);

  return new Map(
    [...rolesOf].map(([id, roles]) => [
      id,
      combineRoleSettingValues(
        ref.definition,
        [...roles].map(role => byRole.get(role)),
      ) as RoleSettingValue<D>,
    ]),
  );
};
