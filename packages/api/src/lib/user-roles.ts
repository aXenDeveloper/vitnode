import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";

import { core_roles } from "@/database/roles";
import { core_users_secondary_roles } from "@/database/users";

import { createRequestMemo } from "./request-scope";

/** One `core_roles` row, every column. */
export type RoleRow = typeof core_roles.$inferSelect;

const roleIdMemo = createRequestMemo<readonly number[]>();
const roleRowMemo = createRequestMemo<readonly RoleRow[]>();

/**
 * Every role id a user has - the primary `roleId` plus secondary roles - with
 * duplicates removed. The secondary roles are read live, once per request (or
 * page render, see `requestScopeOf`) and user. Server-only.
 */
export const getUserRoleIds = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<number[]> => {
  const ids = await roleIdMemo.get(c, `${user.id}:${user.roleId}`, async () => {
    const secondary = await c
      .get("db")
      .select({ roleId: core_users_secondary_roles.roleId })
      .from(core_users_secondary_roles)
      .where(eq(core_users_secondary_roles.userId, user.id));

    return [...new Set([user.roleId, ...secondary.map(row => row.roleId)])];
  });

  return [...ids];
};

/**
 * The `core_roles` rows of `roleIds`, every setting at once, so the policies
 * one request resolves (mentions, uploads, reactions, own content...) share a
 * single query instead of reading a column or two each. Unknown ids are
 * skipped. Read live once per request (or page render) and set of ids.
 * Server-only.
 */
export const loadRoles = async (
  c: Context,
  roleIds: readonly number[],
): Promise<readonly RoleRow[]> => {
  const ids = [...new Set(roleIds)].sort((a, b) => a - b);
  if (ids.length === 0) return [];

  return await roleRowMemo.get(
    c,
    ids.join(","),
    async () =>
      await c
        .get("db")
        .select()
        .from(core_roles)
        .where(inArray(core_roles.id, ids)),
  );
};

/** {@link loadRoles} for every role of `user`. Server-only. */
export const loadUserRoles = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<readonly RoleRow[]> =>
  await loadRoles(c, await getUserRoleIds(c, user));

/**
 * Drops the role ids and rows this request remembered, after it changed a
 * role or someone's roles.
 */
export const forgetUserRoles = (c: Context): void => {
  roleIdMemo.forget(c);
  roleRowMemo.forget(c);
};
