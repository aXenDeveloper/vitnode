import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";

import type { ContentPublicPerson } from "@/content/public-person";

import { core_files } from "@/database/files";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { storageUrlOf } from "@/lib/storage-url";
import { publicFullNameOf } from "@/lib/user-personal-information";

export type { ContentPublicPerson } from "@/content/public-person";
export { zodContentPublicPerson as zodPublicPerson } from "@/content/public-person";

export type PublicPerson = ContentPublicPerson;

/**
 * Every person a page names, keyed by user id: one query for the people and one
 * for the names of their roles.
 */
export const loadPublicPeople = async (
  c: Context,
  ids: readonly unknown[],
): Promise<Map<number, PublicPerson>> => {
  const unique = [
    ...new Set(
      ids.filter((id): id is number => typeof id === "number" && id > 0),
    ),
  ];
  if (unique.length === 0) return new Map();

  const fields = c.get("core").personalInformationFields;

  const rows = await c
    .get("db")
    .select({
      avatarColor: core_users.avatarColor,
      avatarKey: core_files.key,
      firstName: core_users.firstName,
      id: core_users.id,
      lastName: core_users.lastName,
      name: core_users.name,
      nameCode: core_users.nameCode,
      roleColor: core_roles.color,
      roleId: core_users.roleId,
      rolePrefix: core_roles.prefix,
      reputation: core_users.reputation,
      showRealName: core_users.showRealName,
    })
    .from(core_users)
    .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
    .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
    .where(inArray(core_users.id, unique));

  const roleNames = await resolveRoleNames(
    c,
    rows.map(row => row.roleId),
  );

  return new Map(
    rows.map(row => [
      row.id,
      {
        avatarColor: row.avatarColor,
        avatarUrl: storageUrlOf(c, row.avatarKey),
        fullName: publicFullNameOf(row, fields),
        id: row.id,
        name: row.name,
        nameCode: row.nameCode,
        reputation: row.reputation,
        role: {
          color: row.roleColor ?? null,
          name: roleNames.get(row.roleId) ?? [],
          prefix: row.rolePrefix ?? null,
        },
      },
    ]),
  );
};
