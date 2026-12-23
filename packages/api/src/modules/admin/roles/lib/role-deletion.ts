import type { Context } from "hono";

import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import { findRootHolders } from "@/lib/moderation/sanctions/load";
import { forEachSqlBatch } from "@/lib/sql-batches";
import { readDefaultRoleId } from "@/models/role-grants";
import { assertStaffMembersWithinCallerCeiling } from "@/modules/admin/users/lib/assert-edit-user-permission";

import type { MembershipChange } from "./role-sanctions";

import {
  assertCanChangeSanctionedMemberships,
  assertCanEndRoleSanctions,
  findStaffIds,
  sanctionedAmong,
} from "./role-sanctions";

type Db = Omit<Context["var"]["db"], "$client">;
type Reader = Pick<Db, "select" | "selectDistinct">;

/** Who a role's deletion reaches, and which roles each of them gains or loses. */
export interface RoleDeletionPlan {
  changes: MembershipChange[];
  /** Everyone who loses the role, as their primary or a secondary one. */
  holderIds: number[];
  /** Members whose primary role it is, who move to the target. */
  primaryIds: number[];
}

/**
 * Compares everyone's roles before and after the deletion. A member who already
 * holds the target as a secondary role gains nothing by the move. Someone whose
 * running temporary role hides one of these roles counts too: the role that
 * would have come back does not, or the default one comes back instead.
 */
export const planRoleDeletion = async (
  db: Reader,
  { roleId, targetRoleId }: { roleId: number; targetRoleId: null | number },
): Promise<RoleDeletionPlan> => {
  const grants = core_users_role_grants;
  const [primary, secondary, inTarget, temporary] = await Promise.all([
    db
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.roleId, roleId)),
    db
      .select({ id: core_users_secondary_roles.userId })
      .from(core_users_secondary_roles)
      .where(eq(core_users_secondary_roles.roleId, roleId)),
    targetRoleId === null
      ? []
      : db
          .select({ id: core_users.id })
          .from(core_users)
          .innerJoin(
            core_users_secondary_roles,
            and(
              eq(core_users_secondary_roles.userId, core_users.id),
              eq(core_users_secondary_roles.roleId, targetRoleId),
            ),
          )
          .where(eq(core_users.roleId, roleId)),
    db
      .select({
        previousRoleId: grants.previousRoleId,
        roleId: grants.roleId,
        userId: grants.userId,
      })
      .from(grants)
      .where(
        and(
          isNull(grants.endedAt),
          eq(grants.slot, "primary"),
          or(eq(grants.roleId, roleId), eq(grants.previousRoleId, roleId)),
        ),
      ),
  ]);

  const changes = new Map<
    number,
    { added: Set<number>; removed: Set<number> }
  >();
  const changeOf = (userId: number) => {
    const known = changes.get(userId);
    if (known) return known;
    const change = { added: new Set<number>(), removed: new Set<number>() };
    changes.set(userId, change);

    return change;
  };

  const kept = new Set(inTarget.map(row => row.id));
  for (const { id } of primary) {
    const change = changeOf(id);
    change.removed.add(roleId);
    if (targetRoleId !== null && !kept.has(id)) change.added.add(targetRoleId);
  }
  for (const { id } of secondary) changeOf(id).removed.add(roleId);

  const waiting = temporary.filter(grant => grant.previousRoleId === roleId);
  const defaultRoleId = waiting.length > 0 ? await readDefaultRoleId(db) : null;
  for (const grant of temporary) {
    const change = changeOf(grant.userId);
    if (grant.previousRoleId === roleId) {
      change.removed.add(roleId);
      if (defaultRoleId !== null) change.added.add(defaultRoleId);
    } else if (
      grant.previousRoleId !== null &&
      grant.previousRoleId !== targetRoleId
    ) {
      change.removed.add(grant.previousRoleId);
    }
  }

  return {
    changes: [...changes].map(([userId, { added, removed }]) => ({
      added: [...added],
      removed: [...removed],
      userId,
    })),
    holderIds: [...new Set([...primary, ...secondary].map(row => row.id))],
    primaryIds: primary.map(row => row.id),
  };
};

/** Members who gain one of `sanctionedRoleIds`. */
const gainingAny = (
  { changes }: RoleDeletionPlan,
  sanctionedRoleIds: ReadonlySet<number>,
): number[] =>
  changes
    .filter(({ added = [] }) => added.some(id => sanctionedRoleIds.has(id)))
    .map(({ userId }) => userId);

const sanctionsGained = async (db: Reader, plan: RoleDeletionPlan) => {
  const rows = await sanctionedAmong(db, [
    ...new Set(plan.changes.flatMap(({ added = [] }) => added)),
  ]);

  return {
    rows,
    userIds: gainingAny(plan, new Set(rows.map(row => row.roleId))),
  };
};

/**
 * Whether the admin may delete the role with everything that does to who is
 * sanctioned: end the role's own sanctions, and hand its members the target's.
 * Returns the ended ones for the audit entry. Inside the delete pass its
 * transaction, after {@link lockRoleDeletion}.
 *
 * @throws `403`.
 */
export const assertCanDeleteRoleWithSanctions = async (
  c: Context,
  { plan, roleId }: { plan: RoleDeletionPlan; roleId: number },
  db: Reader = c.get("db"),
): Promise<{ id: number; type: SanctionType }[]> => {
  const ended = await assertCanEndRoleSanctions(c, roleId, db);
  await assertCanChangeSanctionedMemberships(c, plan.changes, db);

  const gaining = new Set((await sanctionsGained(db, plan)).userIds);
  if (gaining.size > 0) {
    const staff = await findStaffIds(db);
    await assertStaffMembersWithinCallerCeiling(
      c,
      staff.filter(id => gaining.has(id)),
      db,
    );
  }

  return ended;
};

/** The two roles as they are now that they are locked. */
export interface LockedDeletion {
  exists: boolean;
  targetAssignable: boolean;
}

/**
 * Locks everyone in `plan`, then the roles, in the order of
 * `lockContentAuthorStanding`: members by id, then roles by id. From here on
 * nobody can join the role, and neither role's sanctions can change. Members who
 * joined before that are not locked, so read the plan again and start over when
 * it names someone new.
 */
export const lockRoleDeletion = async (
  tx: Db,
  {
    plan,
    roleId,
    targetRoleId,
  }: { plan: RoleDeletionPlan; roleId: number; targetRoleId: null | number },
): Promise<LockedDeletion> => {
  const userIds = plan.changes
    .map(({ userId }) => userId)
    .sort((a, b) => a - b);
  await forEachSqlBatch(userIds, 1, async page => {
    await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(inArray(core_users.id, page))
      .orderBy(asc(core_users.id))
      .for("update");
  });

  const lockRole = async (id: number, strength: "key share" | "update") => {
    const [role] = await tx
      .select({ guest: core_roles.guest })
      .from(core_roles)
      .where(eq(core_roles.id, id))
      .for(strength);

    return role;
  };
  // The target only has to keep its sanctions, so its members go on writing.
  if (targetRoleId === null) {
    return {
      exists: (await lockRole(roleId, "update")) !== undefined,
      targetAssignable: false,
    };
  }
  const targetFirst = targetRoleId < roleId;
  const early = targetFirst
    ? await lockRole(targetRoleId, "key share")
    : undefined;
  const role = await lockRole(roleId, "update");
  const target = targetFirst
    ? early
    : await lockRole(targetRoleId, "key share");

  return {
    exists: role !== undefined,
    targetAssignable: target !== undefined && !target.guest,
  };
};

/** What deleting a role would do to who is sanctioned, for the AdminCP. */
export interface RoleDeletionImpact {
  /** Whether the API would refuse it, for this admin. */
  allowed: boolean;
  /** Sanctions that end with the role. */
  ended: SanctionType[];
  /** Sanctions its members get from the role they move to. */
  gained: SanctionType[];
  /** How many members get them. Root members inherit none. */
  gainedCount: number;
}

/** Reads {@link RoleDeletionImpact}. Decides nothing: the delete checks again. */
export const readRoleDeletionImpact = async (
  c: Context,
  { roleId, targetRoleId }: { roleId: number; targetRoleId: null | number },
): Promise<RoleDeletionImpact> => {
  const db = c.get("db");
  const [plan, ended] = await Promise.all([
    planRoleDeletion(db, { roleId, targetRoleId }),
    sanctionedAmong(db, [roleId]),
  ]);
  const { rows, userIds } = await sanctionsGained(db, plan);
  const roots = await findRootHolders(db, userIds);

  let allowed = true;
  try {
    await assertCanDeleteRoleWithSanctions(c, { plan, roleId });
  } catch (error) {
    if (!(error instanceof HTTPException) || error.status !== 403) throw error;
    allowed = false;
  }

  return {
    allowed,
    ended: [...new Set(ended.map(row => row.type))],
    gained: [...new Set(rows.map(row => row.type))],
    gainedCount: userIds.length - roots.size,
  };
};
