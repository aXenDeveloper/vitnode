import type { Context } from "hono";

import { core_admin_permissions as admins } from "@vitnode/api/database/admins";
import { core_moderators_permissions as moderators } from "@vitnode/api/database/moderators";
import { core_roles as roles } from "@vitnode/api/database/roles";
import { core_users_secondary_roles as memberships } from "@vitnode/api/database/users";
import { core_moderation_role_sanctions as sanctions } from "@vitnode/api/database/warnings";
import { resolveRoleNames } from "@vitnode/api/lib/resolve-role-names";
import { and, eq, inArray, isNull, gt, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

type Db = Pick<Context["var"]["db"], "select">;
type Tx = Parameters<Parameters<Context["var"]["db"]["transaction"]>[0]>[0];

// Check current permissions independently of the configured allowlist. Role
// editing and moderation take a lock on the same role row.
const eligible = (db: Db, ids: readonly number[]) =>
  db
    .select({ id: roles.id })
    .from(roles)
    .leftJoin(admins, eq(admins.roleId, roles.id))
    .leftJoin(moderators, eq(moderators.roleId, roles.id))
    .leftJoin(
      sanctions,
      and(
        eq(sanctions.roleId, roles.id),
        isNull(sanctions.revokedAt),
        or(isNull(sanctions.endsAt), gt(sanctions.endsAt, new Date())),
      ),
    )
    .where(
      and(
        inArray(roles.id, [...ids]),
        eq(roles.root, false),
        eq(roles.default, false),
        eq(roles.protected, false),
        eq(roles.guest, false),
        isNull(admins.id),
        isNull(moderators.id),
        isNull(sanctions.id),
      ),
    )
    .orderBy(roles.id);

export const selectableRoles = async (
  c: Context,
  roleIds: readonly number[],
) => {
  if (!roleIds.length) return [];
  const db = c.get("db");
  const choices = await eligible(db, roleIds);
  const names = await resolveRoleNames(
    c,
    choices.map(({ id }) => id),
  );
  return choices.map(({ id }) => ({ id, names: names.get(id) ?? [] }));
};

export const requireEligibleRole = async (
  tx: Tx,
  roleId: number,
  ids: readonly number[],
) => {
  if (!ids.includes(roleId)) throw new HTTPException(403);
  const [locked] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.id, roleId))
    .for("update");
  if (!locked) throw new HTTPException(403);
  const [role] = await eligible(tx, [roleId]);
  if (!role) throw new HTTPException(403);
};

export const assignSecondaryRole = async (
  tx: Tx,
  member: { id: number; roleId: number },
  roleId: number,
  ids: readonly number[],
) => {
  await requireEligibleRole(tx, roleId, ids);
  if (member.roleId === roleId) throw new HTTPException(409);
  const [added] = await tx
    .insert(memberships)
    .values({ userId: member.id, roleId })
    .onConflictDoNothing()
    .returning({ id: memberships.roleId });
  // Never consume a seat for an existing membership or convert a temporary grant.
  if (!added) throw new HTTPException(409);
};
