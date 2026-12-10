import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { RoleGrantsDb } from "@/models/role-grants";

import { core_files } from "@/database/files";
import { core_roles } from "@/database/roles";
import { core_users, core_users_role_grants } from "@/database/users";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { storageUrlOf } from "@/lib/storage-url";

export const grantAvatarFile = alias(core_files, "grant_user_avatar_file");
export const grantCreatedBy = alias(core_users, "grant_created_by");
const avatarFile = grantAvatarFile;
const createdBy = grantCreatedBy;

/** The columns a grant row is read with; spread into a select. */
export const grantRowSelection = {
  avatarColor: core_users.avatarColor,
  avatarKey: avatarFile.key,
  createdAt: core_users_role_grants.createdAt,
  createdById: createdBy.id,
  createdByName: createdBy.name,
  endedAt: core_users_role_grants.endedAt,
  endReason: core_users_role_grants.endReason,
  expiresAt: core_users_role_grants.expiresAt,
  id: core_users_role_grants.id,
  note: core_users_role_grants.note,
  previousRoleId: core_users_role_grants.previousRoleId,
  roleId: core_users_role_grants.roleId,
  slot: core_users_role_grants.slot,
  source: core_users_role_grants.source,
  sourceRef: core_users_role_grants.sourceRef,
  startsAt: core_users_role_grants.startsAt,
  userId: core_users.id,
  userName: core_users.name,
  userNameCode: core_users.nameCode,
};

/** `from core_users_role_grants` with the joins {@link grantRowSelection} reads. */
export const selectGrantRows = (db: RoleGrantsDb) =>
  db
    .select(grantRowSelection)
    .from(core_users_role_grants)
    .innerJoin(core_users, eq(core_users.id, core_users_role_grants.userId))
    .leftJoin(avatarFile, eq(avatarFile.id, core_users.avatarId))
    .leftJoin(createdBy, eq(createdBy.id, core_users_role_grants.createdById));

const plainGrantRows = (db: RoleGrantsDb) => selectGrantRows(db);

/** One row {@link selectGrantRows} returns. */
export type GrantRow = Awaited<ReturnType<typeof plainGrantRows>>[number];

/** Turns raw grant rows into the API shape, resolving role names and colors in two queries. */
export const toGrantResponses = async (c: Context, rows: GrantRow[]) => {
  const roleIds = [
    ...new Set(
      rows.flatMap(row =>
        row.previousRoleId === null
          ? [row.roleId]
          : [row.roleId, row.previousRoleId],
      ),
    ),
  ];
  const [names, colors] = await Promise.all([
    resolveRoleNames(c, roleIds),
    roleIds.length
      ? c
          .get("db")
          .select({ color: core_roles.color, id: core_roles.id })
          .from(core_roles)
          .where(inArray(core_roles.id, roleIds))
      : Promise.resolve([] as { color: null | string; id: number }[]),
  ]);
  const colorOf = new Map(colors.map(row => [row.id, row.color]));
  const roleRef = (id: number) => ({
    color: colorOf.get(id) ?? null,
    id,
    name: names.get(id) ?? [],
  });

  return rows.map(row => ({
    createdAt: row.createdAt,
    createdBy:
      row.createdById !== null && row.createdByName !== null
        ? { id: row.createdById, name: row.createdByName }
        : null,
    endedAt: row.endedAt,
    endReason: row.endReason,
    expiresAt: row.expiresAt,
    id: row.id,
    note: row.note,
    previousRole:
      row.previousRoleId === null ? null : roleRef(row.previousRoleId),
    role: roleRef(row.roleId),
    slot: row.slot,
    source: row.source,
    sourceRef: row.sourceRef,
    startsAt: row.startsAt,
    user: {
      avatarColor: row.avatarColor,
      avatarUrl: storageUrlOf(c, row.avatarKey),
      id: row.userId,
      name: row.userName,
      nameCode: row.userNameCode,
    },
  }));
};
