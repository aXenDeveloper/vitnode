import type { Context } from "hono";

import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { core_moderation_role_sanctions } from "@/database/warnings";
import {
  roleSanctionAppliedEvent,
  roleSanctionRevokedEvent,
} from "@/events/roles";
import { roleAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { isUniqueViolation } from "@/lib/db-errors";
import { disconnectRoleMembers } from "@/lib/moderation/sanctions/connections";
import {
  activeSanctionCondition,
  findRootHolders,
  forgetSanctions,
} from "@/lib/moderation/sanctions/load";
import {
  insertRoleSanction,
  liftRoleSanction,
  lockSanctionableRole,
  SanctionError,
} from "@/lib/moderation/sanctions/write";
import { isSanctionActiveAt } from "@/lib/moderation/warnings";
import { loadPublicPeople } from "@/lib/public-people";
import { manifest } from "@/manifest";
import { currentAdminUser } from "@/modules/admin/staff/lib/staff-entry-guards";
import { assertStaffMembersWithinCallerCeiling } from "@/modules/admin/users/lib/assert-edit-user-permission";

import { assertCanManageAdminRole } from "./assert-manage-admin-role";

type Db = Omit<Context["var"]["db"], "$client">;

/** Ended sanctions the AdminCP shows, newest first. */
const HISTORY_LIMIT = 20;

const assertRolesPermission = async (
  c: Context,
  permission: "can_edit" | "can_manage_sanctions",
): Promise<void> => {
  await assertStaffPermission(c, {
    module: "roles",
    permission,
    plugin: manifest.id,
    type: "admin",
  });
};

/** Everyone who holds one of `roleIds`, as their primary or a secondary one. */
const holdersOf = async (
  db: Pick<Db, "select">,
  roleIds: number[],
): Promise<number[]> => {
  if (roleIds.length === 0) return [];
  const [primary, secondary] = await Promise.all([
    db
      .select({ id: core_users.id })
      .from(core_users)
      .where(inArray(core_users.roleId, roleIds)),
    db
      .select({ id: core_users_secondary_roles.userId })
      .from(core_users_secondary_roles)
      .where(inArray(core_users_secondary_roles.roleId, roleIds)),
  ]);

  return [...new Set([...primary, ...secondary].map(row => row.id))];
};

/** Which of `userIds` hold the role, as their primary or a secondary one. */
const holdersAmong = async (
  db: Pick<Db, "select">,
  roleId: number,
  userIds: number[],
): Promise<number[]> => {
  if (userIds.length === 0) return [];
  const [primary, secondary] = await Promise.all([
    db
      .select({ id: core_users.id })
      .from(core_users)
      .where(
        and(eq(core_users.roleId, roleId), inArray(core_users.id, userIds)),
      ),
    db
      .select({ id: core_users_secondary_roles.userId })
      .from(core_users_secondary_roles)
      .where(
        and(
          eq(core_users_secondary_roles.roleId, roleId),
          inArray(core_users_secondary_roles.userId, userIds),
        ),
      ),
  ]);

  return [...new Set([...primary, ...secondary].map(row => row.id))];
};

const isOwnRole = async (
  c: Context,
  roleId: number,
  db: Pick<Db, "select"> = c.get("db"),
): Promise<boolean> =>
  (await holdersAmong(db, roleId, [currentAdminUser(c).id])).length > 0;

/**
 * Everyone who is staff through an entry of their own or through a role. Reads
 * the staff list, which is short, not a role's members.
 */
export const findStaffIds = async (
  db: Pick<Db, "select">,
): Promise<number[]> => {
  const tables = [core_admin_permissions, core_moderators_permissions] as const;
  const [roots, ...entries] = await Promise.all([
    db
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.root, true)),
    ...tables.map(async table =>
      db.select({ roleId: table.roleId, userId: table.userId }).from(table),
    ),
  ]);
  const flat = entries.flat();
  const staffRoleIds = [
    ...new Set([...roots.map(row => row.id), ...flat.map(row => row.roleId)]),
  ].filter(id => id !== null);

  return [
    ...new Set([
      ...flat.map(row => row.userId),
      ...(await holdersOf(db, staffRoleIds)),
    ]),
  ].filter(id => id !== null);
};

/** Staff who hold the role although it is an ordinary one. */
const findStaffMembers = async (
  db: Pick<Db, "select">,
  roleId: number,
): Promise<number[]> => await holdersAmong(db, roleId, await findStaffIds(db));

/**
 * Who may sanction a role: `can_manage_sanctions` and `can_edit`, plus the
 * elevated permission for a staff role - and for an ordinary role some staff
 * hold, so nobody reaches a colleague through it whom they could not touch
 * directly. Inside a write pass its transaction as `db`.
 *
 * @throws `403`.
 */
export const assertCanSanctionRole = async (
  c: Context,
  roleId: number,
  db: Pick<Db, "select"> = c.get("db"),
): Promise<void> => {
  await assertRolesPermission(c, "can_manage_sanctions");
  await assertRolesPermission(c, "can_edit");
  await assertCanManageAdminRole(
    c,
    { permission: "can_edit_admin", roleId },
    db,
  );
  await assertStaffMembersWithinCallerCeiling(
    c,
    await findStaffMembers(db, roleId),
    db,
  );
};

/** How many members a sanction of the role reaches: everyone but root. */
const countAffected = async (c: Context, roleId: number): Promise<number> => {
  const db = c.get("db");
  const [[primary], [secondary], rootRoles] = await Promise.all([
    db
      .select({ total: count() })
      .from(core_users)
      .where(eq(core_users.roleId, roleId)),
    db
      .select({ total: count() })
      .from(core_users_secondary_roles)
      .innerJoin(
        core_users,
        eq(core_users.id, core_users_secondary_roles.userId),
      )
      .where(
        and(
          eq(core_users_secondary_roles.roleId, roleId),
          ne(core_users.roleId, roleId),
        ),
      ),
    db
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.root, true)),
  ]);
  const roots = await holdersOf(
    db,
    rootRoles.map(row => row.id),
  );
  const immune = await holdersAmong(db, roleId, roots);

  return primary.total + secondary.total - immune.length;
};

/** Why this role cannot be sanctioned by this admin; `null` when it can. */
const blockedFor = async (
  c: Context,
  role: { guest: boolean; id: number; root: boolean },
): Promise<"guest_role" | "own_role" | "root_role" | null> => {
  if (role.root) return "root_role";
  if (role.guest) return "guest_role";

  return (await isOwnRole(c, role.id)) ? "own_role" : null;
};

const findRole = async (c: Context, roleId: number) => {
  const [role] = await c
    .get("db")
    .select({
      guest: core_roles.guest,
      id: core_roles.id,
      root: core_roles.root,
    })
    .from(core_roles)
    .where(eq(core_roles.id, roleId))
    .limit(1);

  return role ?? null;
};

/**
 * A role's active sanctions and its latest ended ones, reasons and staff
 * included, for the AdminCP only. `null` for an unknown role.
 */
export const listRoleSanctions = async (c: Context, roleId: number) => {
  const role = await findRole(c, roleId);
  if (!role) return null;

  const table = core_moderation_role_sanctions;
  const now = new Date();
  const db = c.get("db");
  const [active, latest, memberCount, blocked] = await Promise.all([
    db
      .select()
      .from(table)
      .where(and(eq(table.roleId, roleId), activeSanctionCondition(table, now)))
      .orderBy(desc(table.startsAt), desc(table.id)),
    db
      .select()
      .from(table)
      .where(eq(table.roleId, roleId))
      .orderBy(desc(table.startsAt), desc(table.id))
      .limit(HISTORY_LIMIT),
    countAffected(c, roleId),
    blockedFor(c, role),
  ]);
  const people = await loadPublicPeople(
    c,
    [...active, ...latest].flatMap(row => [row.createdById, row.revokedById]),
  );
  const person = (id: null | number) =>
    id === null ? null : (people.get(id) ?? null);
  const toView = (row: (typeof latest)[number]) => ({
    createdBy: person(row.createdById),
    endsAt: row.endsAt,
    id: row.id,
    reason: row.reason,
    revokedAt: row.revokedAt,
    revokedBy: person(row.revokedById),
    revokeReason: row.revokeReason,
    startsAt: row.startsAt,
    type: row.type,
  });

  return {
    active: active.map(toView),
    blocked,
    history: latest.filter(row => !isSanctionActiveAt(row, now)).map(toView),
    memberCount,
  };
};

export interface ApplyRoleSanctionInput {
  endsAt: Date | null;
  idempotencyKey: string;
  reason: string;
  roleId: number;
  type: SanctionType;
}

const findApplied = async (
  c: Context,
  { idempotencyKey, roleId }: ApplyRoleSanctionInput,
): Promise<boolean> => {
  const [existing] = await c
    .get("db")
    .select({ roleId: core_moderation_role_sanctions.roleId })
    .from(core_moderation_role_sanctions)
    .where(
      and(
        eq(core_moderation_role_sanctions.createdById, currentAdminUser(c).id),
        eq(core_moderation_role_sanctions.idempotencyKey, idempotencyKey),
      ),
    )
    .limit(1);
  if (existing && existing.roleId !== roleId) {
    throw new HTTPException(409, {
      res: Response.json({ error: "idempotency_conflict" }, { status: 409 }),
    });
  }

  return existing !== undefined;
};

/**
 * Applies a sanction to a role: one row, one audit entry and one event however
 * many members hold it. A retry with the same `idempotencyKey` changes nothing.
 * Check {@link assertCanSanctionRole} first.
 *
 * @throws {SanctionError}
 */
export const applyRoleSanction = async (
  c: Context,
  input: ApplyRoleSanctionInput,
): Promise<void> => {
  if (await findApplied(c, input)) return;

  const { roleId } = input;
  const label = await roleAuditLabel(c, roleId);
  let row: Awaited<ReturnType<typeof insertRoleSanction>>;
  try {
    row = await c.get("db").transaction(async tx => {
      const applied = await insertRoleSanction(tx, {
        ...input,
        actor: { type: "staff", userId: currentAdminUser(c).id },
      });
      await writeAuditLog(
        c,
        {
          action: "role.sanction_applied",
          metadata: {
            endsAt: applied.endsAt?.toISOString() ?? null,
            sanctionId: applied.id,
            type: applied.type,
          },
          target: { id: roleId, label, type: "role" },
        },
        tx,
      );

      return applied;
    });
  } catch (error) {
    if (isUniqueViolation(error) && (await findApplied(c, input))) return;
    throw error;
  }

  forgetSanctions(c);
  if (row.type === "suspension") disconnectRoleMembers(c, roleId);
  await c.get("events").emit(roleSanctionAppliedEvent, {
    endsAt: row.endsAt?.toISOString() ?? null,
    roleId,
    sanctionId: row.id,
    type: row.type,
  });
};

/**
 * Lifts one sanction of a role. The role's others, and those of its members
 * themselves, keep applying. `not_found` also for a sanction of another role.
 *
 * @throws {SanctionError}
 */
export const revokeRoleSanction = async (
  c: Context,
  { id, reason, roleId }: { id: number; reason: string; roleId: number },
): Promise<"already_revoked" | "revoked"> => {
  const actor = { type: "staff" as const, userId: currentAdminUser(c).id };
  const label = await roleAuditLabel(c, roleId);
  const lifted = await c.get("db").transaction(async tx => {
    await lockSanctionableRole(tx, { actor, roleId });
    const table = core_moderation_role_sanctions;
    const [known] = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.id, id), eq(table.roleId, roleId)))
      .limit(1);
    if (!known) throw new SanctionError("not_found");

    const row = await liftRoleSanction(tx, {
      id,
      reason,
      revokedById: actor.userId,
      roleId,
    });
    if (!row) return null;
    await writeAuditLog(
      c,
      {
        action: "role.sanction_revoked",
        metadata: { sanctionId: id, type: row.type },
        target: { id: roleId, label, type: "role" },
      },
      tx,
    );

    return row;
  });
  if (!lifted) return "already_revoked";

  forgetSanctions(c);
  await c.get("events").emit(roleSanctionRevokedEvent, {
    revokedById: actor.userId,
    roleId,
    sanctionId: id,
    type: lifted.type,
  });

  return "revoked";
};

/** The roles among `roleIds` that carry an active sanction. */
export const sanctionedAmong = async (
  db: Pick<Db, "select">,
  roleIds: number[],
): Promise<{ id: number; roleId: number; type: SanctionType }[]> =>
  roleIds.length === 0
    ? []
    : await db
        .select({
          id: core_moderation_role_sanctions.id,
          roleId: core_moderation_role_sanctions.roleId,
          type: core_moderation_role_sanctions.type,
        })
        .from(core_moderation_role_sanctions)
        .where(
          and(
            inArray(core_moderation_role_sanctions.roleId, roleIds),
            activeSanctionCondition(core_moderation_role_sanctions, new Date()),
          ),
        );

/** The roles one member starts and stops holding, not the ones they keep. */
export interface MembershipChange {
  added?: readonly number[];
  removed?: readonly number[];
  userId: number;
}

/**
 * {@link assertCanChangeSanctionedMembership} for many members at once: one
 * refusal refuses them all. Reads the roles' sanctions in one query, however
 * many members change. Inside a write pass its transaction as `db`, after
 * locking the members and the roles.
 *
 * @throws `403`.
 */
export const assertCanChangeSanctionedMemberships = async (
  c: Context,
  changes: readonly MembershipChange[],
  db: Pick<Db, "select" | "selectDistinct"> = c.get("db"),
): Promise<void> => {
  const roleIds = new Set(
    changes.flatMap(({ added = [], removed = [] }) => [...added, ...removed]),
  );
  const sanctioned = new Set(
    (await sanctionedAmong(db, [...roleIds])).map(row => row.roleId),
  );
  if (sanctioned.size === 0) return;
  const touches = (ids: readonly number[] = []) =>
    ids.some(id => sanctioned.has(id));

  const callerId = currentAdminUser(c).id;
  const own = changes.some(
    ({ added, removed, userId }) =>
      userId === callerId && (touches(added) || touches(removed)),
  );
  // Root inherits nothing, so root's own roles change nothing here.
  if (own && !(await findRootHolders(db, [callerId])).has(callerId)) {
    throw new HTTPException(403, { message: "Forbidden" });
  }
  if (changes.some(({ added }) => touches(added))) {
    await assertRolesPermission(c, "can_manage_sanctions");
  }
};

/**
 * Giving a member a sanctioned role sanctions them, so it needs
 * `can_manage_sanctions`. Taking one away only takes its effect away, which
 * needs nothing more - except on your own account, where neither is allowed, nor
 * is keeping one from coming back under a temporary role.
 * Check it with the roles that change, not with the ones they keep.
 *
 * @throws `403`.
 */
export const assertCanChangeSanctionedMembership = async (
  c: Context,
  change: MembershipChange,
): Promise<void> => {
  await assertCanChangeSanctionedMemberships(c, [change]);
};

/**
 * Deleting a role ends its sanctions. Needs what lifting them would, and
 * returns them for the audit entry, the only trace that stays.
 */
export const assertCanEndRoleSanctions = async (
  c: Context,
  roleId: number,
  db: Pick<Db, "select"> = c.get("db"),
): Promise<{ id: number; type: SanctionType }[]> => {
  const active = await sanctionedAmong(db, [roleId]);
  if (active.length === 0) return [];
  await assertCanSanctionRole(c, roleId, db);
  if (await isOwnRole(c, roleId, db)) {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return active.map(({ id, type }) => ({ id, type }));
};
