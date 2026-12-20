import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type {
  RoleSettingDefinition,
  RoleSettingRef,
  RoleSettingValue,
} from "./role-settings";

import { core_role_settings } from "../database/role-settings";
import { core_roles } from "../database/roles";
import { createRequestMemo } from "./request-scope";
import {
  combineRoleSettingValues,
  isRoleSettingValue,
  roleSettingOffValue,
} from "./role-settings";
import { getUserRoleIds } from "./user-roles";

type StoredValues = ReadonlyMap<number, ReadonlyMap<string, unknown>>;

const storedMemo = createRequestMemo<StoredValues>();
const guestRoleMemo = createRequestMemo<null | number>();

const guestRoleId = async (c: Context): Promise<null | number> =>
  await guestRoleMemo.get(c, "guest", async () => {
    const [role] = await c
      .get("db")
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.guest, true))
      .limit(1);

    return role?.id ?? null;
  });

/** One read per request, plugin and set of roles: role id → key → stored value. */
const storedValues = async (
  c: Context,
  pluginId: string,
  roleIds: readonly number[],
): Promise<StoredValues> => {
  const ids = [...new Set(roleIds)].sort((a, b) => a - b);

  return await storedMemo.get(c, `${pluginId}|${ids.join(",")}`, async () => {
    const byRole = new Map<number, Map<string, unknown>>();
    if (ids.length === 0) return byRole;
    const rows = await c
      .get("db")
      .select({
        key: core_role_settings.key,
        roleId: core_role_settings.roleId,
        value: core_role_settings.value,
      })
      .from(core_role_settings)
      .where(
        and(
          eq(core_role_settings.pluginId, pluginId),
          inArray(core_role_settings.roleId, ids),
        ),
      );
    for (const row of rows) {
      const values = byRole.get(row.roleId) ?? new Map<string, unknown>();
      values.set(row.key, row.value);
      byRole.set(row.roleId, values);
    }

    return byRole;
  });
};

/** A role's value: what it stores when that still fits the definition, else the default. */
const roleValue = (
  definition: RoleSettingDefinition,
  stored: ReadonlyMap<string, unknown> | undefined,
  key: string,
): unknown => {
  const value = stored?.get(key);

  // A plugin update can narrow a range or drop an option.
  return isRoleSettingValue(definition, value) ? value : definition.default;
};

/**
 * Each role's value for `ref`, by role id - for screens that list roles.
 * Roles without a stored value get the default. Server-only.
 */
export const getRoleSettingByRole = async <D extends RoleSettingDefinition>(
  c: Context,
  ref: RoleSettingRef<D>,
  roleIds: readonly number[],
): Promise<Map<number, RoleSettingValue<D>>> => {
  const stored = await storedValues(c, ref.pluginId, roleIds);

  return new Map(
    roleIds.map(roleId => [
      roleId,
      roleValue(
        ref.definition,
        stored.get(roleId),
        ref.key,
      ) as RoleSettingValue<D>,
    ]),
  );
};

/**
 * A member's value for one plugin role setting, combined over their primary
 * and secondary roles: any `true`, the highest limit (unlimited wins) or the
 * most permissive option. Visitors who are not signed in get the Guest role's
 * value, or the "off" value of a setting declared with `guests: false`.
 * Read once per request, plugin and set of roles. Server-only.
 *
 * @param user Whose value to read. Defaults to the signed-in member,
 * `c.get("user")`; pass `null` for a guest.
 *
 * @example
 * ```ts
 * import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
 *
 * import { roleSettings } from "@/role-settings";
 *
 * if (!(await getRoleSetting(c, roleSettings.polls.start))) {
 *   throw new HTTPException(403);
 * }
 * ```
 */
export const getRoleSetting = async <D extends RoleSettingDefinition>(
  c: Context,
  ref: RoleSettingRef<D>,
  user: null | { id: number; roleId: number } = c.get("user") ?? null,
): Promise<RoleSettingValue<D>> => {
  const { definition } = ref;
  if (!user && definition.guests === false) {
    return roleSettingOffValue(definition) as RoleSettingValue<D>;
  }
  const guest = user ? null : await guestRoleId(c);
  const roleIds = user
    ? await getUserRoleIds(c, user)
    : guest === null
      ? []
      : [guest];
  const stored = await storedValues(c, ref.pluginId, roleIds);

  return combineRoleSettingValues(
    definition,
    roleIds.map(roleId => roleValue(definition, stored.get(roleId), ref.key)),
  ) as RoleSettingValue<D>;
};

/** Drops the values this request remembered, after it saved role settings. */
export const forgetRoleSettings = (c: Context): void => {
  storedMemo.forget(c);
};
