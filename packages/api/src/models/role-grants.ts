import type { SQL, SQLWrapper } from "drizzle-orm";
import type { Context } from "hono";

import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";

import type {
  RoleGrantEndReason,
  RoleGrantSlot,
  RoleGrantSource,
} from "@/lib/shared/role-automation";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
  core_role_contributions as slices,
} from "@/database/users";
import {
  roleGrantCreatedEvent,
  roleGrantEndedEvent,
  roleGrantExtendedEvent,
} from "@/events/roles";
import { writeAuditLog } from "@/lib/audit/write";
import { describeError } from "@/lib/error-details";
import { disconnectSuspendedMembers } from "@/lib/moderation/sanctions/connections";
import {
  roleExpiredNotification,
  roleExpiringNotification,
  roleGrantedNotification,
} from "@/lib/notifications/core-types";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import {
  ROLE_GRANT_MAX_DAYS,
  ROLE_GRANT_REMIND_DAYS,
} from "@/lib/shared/role-automation";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";

type Db = EnvVitNode["Variables"]["db"];
/** The database or an open transaction. */
export type RoleGrantsDb = Omit<Db, "$client">;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Why a grant operation was refused. Each code maps to one HTTP status. */
export const ROLE_GRANT_ERROR_STATUS = {
  user_not_found: 404,
  grant_not_found: 404,
  /** The role does not exist, is the guest role, or carries staff powers where they are not allowed. */
  role_not_assignable: 400,
  invalid_expiry: 400,
  /** The member already holds the role for good. */
  already_has_role: 409,
  /** Another temporary primary role is running and `replacePrimary` was not set. */
  primary_grant_active: 409,
  grant_ended: 409,
  /** Extending a grant that never expires. */
  grant_permanent: 409,
} as const;

export type RoleGrantErrorCode = keyof typeof ROLE_GRANT_ERROR_STATUS;

/** Thrown by {@link RoleGrantsModel}. `code` is stable and safe to send to the browser. */
export class RoleGrantError extends Error {
  constructor(code: RoleGrantErrorCode, message?: string) {
    super(message ?? code);
    this.name = "RoleGrantError";
    this.code = code;
    this.status = ROLE_GRANT_ERROR_STATUS[code];
  }

  readonly code: RoleGrantErrorCode;
  readonly status: (typeof ROLE_GRANT_ERROR_STATUS)[RoleGrantErrorCode];
}

/** What {@link planGrantEnd} decides, before anything is written. */
export interface GrantEndPlan {
  endReason: RoleGrantEndReason;
  /** `keep`: leave the secondary row, now owned by nobody (permanent). */
  secondary: "keep" | "none" | "remove";
  /** The primary role to set, or `null` to leave it alone. */
  setPrimaryRoleId: null | number;
}

/**
 * Decides what ending a grant does to a member's roles. Pure, so every
 * caller (staff, the expiry cron job, a replacement) restores the same way.
 *
 * - A primary grant puts the base role (`previousRoleId`) back, or the default
 *   role when that is gone - unless the primary role was changed by someone
 *   else meanwhile: then that choice wins and the grant is `superseded`.
 * - A secondary grant removes only the row it added.
 * - `permanent` keeps the role and only closes the grant.
 */
export const planGrantEnd = ({
  currentPrimaryRoleId,
  defaultRoleId,
  grant,
  previousRoleUsable,
  reason,
}: {
  currentPrimaryRoleId: number;
  defaultRoleId: number;
  grant: { previousRoleId: null | number; roleId: number; slot: RoleGrantSlot };
  /** The base role still exists and may be assigned. */
  previousRoleUsable: boolean;
  reason: RoleGrantEndReason;
}): GrantEndPlan => {
  if (grant.slot === "secondary") {
    return {
      endReason: reason,
      secondary: reason === "permanent" ? "keep" : "remove",
      setPrimaryRoleId: null,
    };
  }

  if (reason === "permanent") {
    return { endReason: reason, secondary: "none", setPrimaryRoleId: null };
  }

  if (currentPrimaryRoleId !== grant.roleId) {
    return {
      endReason: reason === "expired" ? "superseded" : reason,
      secondary: "none",
      setPrimaryRoleId: null,
    };
  }

  return {
    endReason: reason,
    secondary: "none",
    setPrimaryRoleId:
      grant.previousRoleId !== null && previousRoleUsable
        ? grant.previousRoleId
        : defaultRoleId,
  };
};

/**
 * The new end date when time is added: counted from the current end if it is
 * still ahead, otherwise from now, so the days left are never lost.
 */
export const extendedExpiry = ({
  current,
  days,
  now,
}: {
  current: Date | null;
  days: number;
  now: Date;
}): Date => {
  const from = current && current > now ? current : now;

  return new Date(from.getTime() + days * DAY_MS);
};

/** A grant's end from `days` (added to `current`) or an exact `expiresAt`. */
const resolveExpiry = ({
  current,
  days,
  expiresAt,
  now,
}: {
  current: Date | null;
  days?: number;
  expiresAt?: Date;
  now: Date;
}): Date => {
  if (days !== undefined) {
    if (!Number.isInteger(days) || days < 1 || days > ROLE_GRANT_MAX_DAYS) {
      throw new RoleGrantError("invalid_expiry");
    }

    return extendedExpiry({ current, days, now });
  }
  if (!expiresAt || expiresAt <= now) {
    throw new RoleGrantError("invalid_expiry");
  }

  return expiresAt;
};

/**
 * A new end that comes before the current one. Added days never do, except on a
 * grant without an end.
 */
const endsSooner = (current: Date | null, expiresAt?: Date): boolean =>
  current === null || (expiresAt !== undefined && expiresAt < current);

export interface GrantRoleInput {
  /** Who did it; `null` for the system (a promotion rule). */
  createdById?: null | number;
  /** Days from now (or added to a running grant). One of `days` / `expiresAt`. */
  days?: number;
  expiresAt?: Date;
  note?: null | string;
  /** End a running temporary primary role of another role and take its place. */
  replacePrimary?: boolean;
  roleId: number;
  slot: RoleGrantSlot;
  source: RoleGrantSource;
  sourceRef?: null | string;
  userId: number;
}

export interface GrantRoleResult {
  expiresAt: Date | null;
  /** `true` when a running grant of the same role got more time instead. */
  extended: boolean;
  grantId: number;
}

/**
 * The roles a member starts and stops holding, primary and secondary together.
 * A role that waits under a temporary one and is put off or dropped counts as
 * removed.
 */
export interface RoleMembershipChange {
  added: number[];
  removed: number[];
}

interface GrantRow {
  endedAt: Date | null;
  expiresAt: Date | null;
  id: number;
  previousRoleId: null | number;
  roleId: number;
  slot: RoleGrantSlot;
  userId: number;
}

const grantColumns = {
  endedAt: core_users_role_grants.endedAt,
  expiresAt: core_users_role_grants.expiresAt,
  id: core_users_role_grants.id,
  previousRoleId: core_users_role_grants.previousRoleId,
  roleId: core_users_role_grants.roleId,
  slot: core_users_role_grants.slot,
  userId: core_users_role_grants.userId,
};

/**
 * SQL that is true when `roleId` carries staff powers: root, or an admin or
 * moderator permission entry. Promotions never hand these out.
 */
export const isStaffRoleCondition = (roleId: number | SQLWrapper): SQL =>
  sql`(
    exists (select 1 from ${core_roles} where ${core_roles.id} = ${roleId} and ${core_roles.root} = true)
    or exists (select 1 from ${core_admin_permissions} where ${core_admin_permissions.roleId} = ${roleId})
    or exists (select 1 from ${core_moderators_permissions} where ${core_moderators_permissions.roleId} = ${roleId})
  )`;

/** A member's running temporary primary role, if they have one. */
export const readRunningPrimaryGrant = async (
  db: RoleGrantsDb,
  userId: number,
): Promise<Pick<GrantRow, "id" | "previousRoleId" | "roleId"> | undefined> => {
  const [running] = await db
    .select({
      id: core_users_role_grants.id,
      previousRoleId: core_users_role_grants.previousRoleId,
      roleId: core_users_role_grants.roleId,
    })
    .from(core_users_role_grants)
    .where(
      and(
        eq(core_users_role_grants.userId, userId),
        eq(core_users_role_grants.slot, "primary"),
        isNull(core_users_role_grants.endedAt),
      ),
    )
    .limit(1);

  return running;
};

/** The role a member falls back to when the one to restore is gone. */
export const readDefaultRoleId = async (
  db: Pick<RoleGrantsDb, "select">,
): Promise<number> => {
  const [row] = await db
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(eq(core_roles.default, true))
    .orderBy(asc(core_roles.id))
    .limit(1);
  if (!row) throw new Error("No default role is configured.");

  return row.id;
};

/** Clears the caches that still hold a member's previous roles. */
export const invalidateMemberRoles = async (
  c: Context,
  userId: number,
): Promise<void> => {
  await Promise.all([
    invalidateAllStaffPermissions(c),
    invalidateSessionCacheForUser(c, userId),
    disconnectSuspendedMembers(c, [userId]),
  ]);
};

/** A role's name in every language, as role notifications store it. */
export const roleNotificationName = async (
  c: Context,
  roleId: number,
): Promise<{ languageCode: string; value: string }[]> =>
  notificationNameOf(await resolveRoleNames(c, [roleId]), roleId);

const notificationNameOf = (
  names: Awaited<ReturnType<typeof resolveRoleNames>>,
  roleId: number,
) =>
  (names.get(roleId) ?? []).map(({ languageCode, name }) => ({
    languageCode,
    value: name,
  }));

/**
 * Gives, extends and ends temporary roles. Every change writes an audit entry
 * and emits a `role.grant.*` event, and a role change clears the member's
 * permission and session caches. Members are notified when they get a role,
 * before it expires and when it has. Server-only.
 *
 * @example
 * ```ts
 * await new RoleGrantsModel(c).grant({
 *   userId: 42,
 *   roleId: vipRoleId,
 *   slot: "primary",
 *   source: "admin",
 *   days: 30,
 * });
 * ```
 */
export class RoleGrantsModel {
  constructor(c: Context) {
    this.c = c as Context<EnvVitNode>;
  }

  protected readonly c: Context<EnvVitNode>;

  private async assignableRole(
    tx: RoleGrantsDb,
    roleId: number,
  ): Promise<boolean> {
    const [role] = await tx
      .select({ guest: core_roles.guest })
      .from(core_roles)
      .where(eq(core_roles.id, roleId))
      .limit(1);

    return role !== undefined && !role.guest;
  }

  private async auditTarget(tx: RoleGrantsDb, userId: number) {
    const [row] = await tx
      .select({ name: core_users.name })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    return { id: userId, label: row?.name ?? String(userId), type: "user" };
  }

  private async endLocked(
    tx: Tx,
    grant: GrantRow,
    {
      endedById,
      reason,
    }: { endedById: null | number; reason: RoleGrantEndReason },
  ): Promise<{ grant: GrantRow; plan: GrantEndPlan }> {
    const [user] = await tx
      .select({ roleId: core_users.roleId })
      .from(core_users)
      .where(eq(core_users.id, grant.userId))
      .for("update")
      .limit(1);
    if (!user) throw new RoleGrantError("user_not_found");

    const plan = await this.planEnd(tx, grant, {
      currentPrimaryRoleId: user.roleId,
      reason,
    });

    await tx
      .update(core_users_role_grants)
      .set({ endReason: plan.endReason, endedAt: new Date(), endedById })
      .where(eq(core_users_role_grants.id, grant.id));

    if (plan.setPrimaryRoleId !== null) {
      await tx
        .update(core_users)
        .set({ roleId: plan.setPrimaryRoleId })
        .where(eq(core_users.id, grant.userId));
    }
    const ownedRow = and(
      eq(core_users_secondary_roles.userId, grant.userId),
      eq(core_users_secondary_roles.roleId, grant.roleId),
      eq(core_users_secondary_roles.grantId, grant.id),
    );
    if (plan.secondary === "remove") {
      await tx.delete(core_users_secondary_roles).where(ownedRow);
    } else if (plan.secondary === "keep") {
      await tx
        .update(core_users_secondary_roles)
        .set({ grantId: null })
        .where(ownedRow);
    }

    await writeAuditLog(
      this.c,
      {
        action: "user.role_grant_ended",
        changes:
          plan.setPrimaryRoleId === null
            ? null
            : { roleId: { from: user.roleId, to: plan.setPrimaryRoleId } },
        metadata: {
          grantId: grant.id,
          reason: plan.endReason,
          roleId: grant.roleId,
          slot: grant.slot,
        },
        target: await this.auditTarget(tx, grant.userId),
      },
      tx,
    );

    if (reason === "expired") {
      await this.c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: grant.expiresAt?.toISOString() ?? null,
          grantId: grant.id,
          roleName: await roleNotificationName(this.c, grant.roleId),
        },
        idempotencyKey: `role-expired:${grant.id}`,
        recipients: [grant.userId],
        tx,
        type: roleExpiredNotification,
      });
    }

    return { grant, plan };
  }

  private async moveEnd(
    tx: Tx,
    grant: GrantRow,
    expiresAt: Date,
    source?: RoleGrantSource,
  ): Promise<void> {
    await tx
      .update(core_users_role_grants)
      .set({ expiresAt, remindedAt: null })
      .where(eq(core_users_role_grants.id, grant.id));
    await writeAuditLog(
      this.c,
      {
        action: "user.role_grant_extended",
        changes: {
          expiresAt: {
            from: grant.expiresAt?.toISOString() ?? null,
            to: expiresAt.toISOString(),
          },
        },
        metadata: {
          grantId: grant.id,
          roleId: grant.roleId,
          ...(source ? { source } : {}),
        },
        target: await this.auditTarget(tx, grant.userId),
      },
      tx,
    );
  }

  private async planEnd(
    db: RoleGrantsDb,
    grant: GrantRow,
    {
      currentPrimaryRoleId,
      reason,
    }: { currentPrimaryRoleId: number; reason: RoleGrantEndReason },
  ): Promise<GrantEndPlan> {
    return planGrantEnd({
      currentPrimaryRoleId,
      defaultRoleId: await readDefaultRoleId(db),
      grant,
      previousRoleUsable:
        grant.previousRoleId !== null &&
        (await this.assignableRole(db, grant.previousRoleId)),
      reason,
    });
  }

  /** The roles a member holds now, or `null` for an unknown member. */
  private async readHeldRoles(userId: number) {
    const [[user], secondary] = await Promise.all([
      this.db
        .select({ roleId: core_users.roleId })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .limit(1),
      this.db
        .select({
          grantId: core_users_secondary_roles.grantId,
          roleId: core_users_secondary_roles.roleId,
        })
        .from(core_users_secondary_roles)
        .where(eq(core_users_secondary_roles.userId, userId)),
    ]);

    return user ? { primary: user.roleId, secondary } : null;
  }

  /**
   * Ends a running grant and restores the member's roles per
   * {@link planGrantEnd}. Returns `null` when the grant is already ended or,
   * with `skipLocked`, being ended by someone else right now.
   *
   * @throws {RoleGrantError} `grant_not_found`, unless `skipLocked`.
   */
  async end(
    grantId: number,
    {
      endedById = null,
      reason,
      skipLocked = false,
    }: {
      endedById?: null | number;
      reason: Exclude<RoleGrantEndReason, "replaced" | "superseded">;
      skipLocked?: boolean;
    },
  ): Promise<null | {
    endReason: RoleGrantEndReason;
    restoredRoleId: null | number;
  }> {
    const result = await this.db.transaction(async tx => {
      // The member before the grant, as everything that changes roles does.
      const [owner] = await tx
        .select({ userId: core_users_role_grants.userId })
        .from(core_users_role_grants)
        .where(eq(core_users_role_grants.id, grantId))
        .limit(1);
      if (owner) {
        await tx
          .select({ id: core_users.id })
          .from(core_users)
          .where(eq(core_users.id, owner.userId))
          .for("update");
      }
      const locked = tx
        .select(grantColumns)
        .from(core_users_role_grants)
        .where(eq(core_users_role_grants.id, grantId));
      const [grant] = await (
        skipLocked
          ? locked.for("update", { skipLocked: true })
          : locked.for("update")
      ).limit(1);
      if (!grant) {
        if (skipLocked) return null;
        throw new RoleGrantError("grant_not_found");
      }
      if (grant.endedAt) return null;

      return await this.endLocked(tx, grant, { endedById, reason });
    });
    if (!result) return null;

    await invalidateMemberRoles(this.c, result.grant.userId);
    await this.c.get("events").emit(roleGrantEndedEvent, {
      grantId: result.grant.id,
      reason: result.plan.endReason,
      restoredRoleId: result.plan.setPrimaryRoleId,
      roleId: result.grant.roleId,
      userId: result.grant.userId,
    });

    return {
      endReason: result.plan.endReason,
      restoredRoleId: result.plan.setPrimaryRoleId,
    };
  }

  /**
   * Ends every grant whose time is up, oldest first, at most `limit` per call.
   * Safe on several instances at once: a grant another one is ending is skipped.
   */
  async expireDue({ limit = 200 }: { limit?: number } = {}): Promise<number> {
    const due = await this.db
      .select({ id: core_users_role_grants.id })
      .from(core_users_role_grants)
      .where(
        and(
          isNull(core_users_role_grants.endedAt),
          lte(core_users_role_grants.expiresAt, new Date()),
        ),
      )
      .orderBy(asc(core_users_role_grants.expiresAt))
      .limit(limit);

    let ended = 0;
    for (const { id } of due) {
      try {
        const result = await this.end(id, {
          reason: "expired",
          skipLocked: true,
        });
        if (result) ended += 1;
      } catch (error) {
        await this.c
          .get("log")
          .error(
            `[role-grants] Ending grant ${id} failed: ${describeError(error)}`,
          );
      }
    }

    return ended;
  }

  /**
   * Moves a running grant's end: adds `days` (from its current end) or sets
   * `expiresAt`.
   *
   * @throws {RoleGrantError}
   */
  async extend(
    grantId: number,
    change: { days?: number; expiresAt?: Date },
  ): Promise<{ expiresAt: Date }> {
    const now = new Date();
    const result = await this.db.transaction(async tx => {
      const [grant] = await tx
        .select(grantColumns)
        .from(core_users_role_grants)
        .where(eq(core_users_role_grants.id, grantId))
        .for("update")
        .limit(1);
      if (!grant) throw new RoleGrantError("grant_not_found");
      if (grant.endedAt) throw new RoleGrantError("grant_ended");

      const expiresAt = resolveExpiry({
        ...change,
        current: grant.expiresAt,
        now,
      });
      await this.moveEnd(tx, grant, expiresAt);

      return { expiresAt, grant };
    });

    await this.c.get("events").emit(roleGrantExtendedEvent, {
      expiresAt: result.expiresAt.toISOString(),
      grantId: result.grant.id,
      roleId: result.grant.roleId,
      userId: result.grant.userId,
    });

    return { expiresAt: result.expiresAt };
  }

  /**
   * Gives a member a role until `expiresAt` (or for `days`). A running grant
   * of the same role is extended instead. A primary grant remembers the
   * current primary role and puts it back when it ends.
   *
   * @throws {RoleGrantError}
   */
  async grant(
    input: GrantRoleInput,
    purchaseGuard?: (tx: RoleGrantsDb) => Promise<boolean>,
  ): Promise<GrantRoleResult> {
    const now = new Date();
    const { days } = input;
    const expiresAt = resolveExpiry({
      current: null,
      days,
      expiresAt: input.expiresAt,
      now,
    });

    const result = await this.db.transaction(async tx => {
      const [user] = await tx
        .select({ id: core_users.id, roleId: core_users.roleId })
        .from(core_users)
        .where(eq(core_users.id, input.userId))
        .for("update")
        .limit(1);
      if (!user) throw new RoleGrantError("user_not_found");
      const key = input.source === "purchase" ? input.sourceRef : null;
      if (input.source === "purchase") {
        if (!key || input.slot !== "secondary" || !days || !purchaseGuard)
          throw new RoleGrantError("role_not_assignable");
        const [prior] = await tx
          .select()
          .from(slices)
          .where(eq(slices.key, key));
        if (prior) {
          if (
            prior.userId !== user.id ||
            prior.roleId !== input.roleId ||
            prior.days !== days
          )
            throw new RoleGrantError("role_not_assignable");
          return {
            replay: true,
            created: prior.previousEnd === null,
            grantId: prior.grantId,
            expiresAt: prior.endsAt,
          };
        }
        // Serialize staff assignment with the final privilege check. Read permissions
        // in a new statement after taking the lock to observe committed changes.
        await tx
          .select({ id: core_roles.id })
          .from(core_roles)
          .where(eq(core_roles.id, input.roleId))
          .for("update");
        const [safe] = await tx
          .select({ id: core_roles.id })
          .from(core_roles)
          .where(
            and(
              eq(core_roles.id, input.roleId),
              eq(core_roles.default, false),
              eq(core_roles.guest, false),
              sql`not ${isStaffRoleCondition(input.roleId)}`,
            ),
          );
        if (!safe || user.roleId === input.roleId || !(await purchaseGuard(tx)))
          throw new RoleGrantError("role_not_assignable");
      }
      const record = async (
        grantId: number,
        previousEnd: Date | null,
        endsAt: Date,
      ) => {
        if (key && days)
          await tx.insert(slices).values({
            key,
            grantId,
            roleId: input.roleId,
            userId: user.id,
            days,
            previousEnd,
            startsAt: previousEnd && previousEnd > now ? previousEnd : now,
            endsAt,
          });
      };
      if (!(await this.assignableRole(tx, input.roleId))) {
        throw new RoleGrantError("role_not_assignable");
      }

      const [running] = await tx
        .select(grantColumns)
        .from(core_users_role_grants)
        .where(
          and(
            eq(core_users_role_grants.userId, user.id),
            eq(core_users_role_grants.roleId, input.roleId),
            isNull(core_users_role_grants.endedAt),
          ),
        )
        .for("update")
        .limit(1);

      if (running) {
        if (running.expiresAt === null) {
          throw new RoleGrantError("grant_permanent");
        }
        const extendedTo = resolveExpiry({
          current: running.expiresAt,
          days,
          expiresAt: input.expiresAt,
          now,
        });
        if (key && running.slot !== "secondary")
          throw new RoleGrantError("role_not_assignable");
        await this.moveEnd(tx, running, extendedTo, input.source);
        await record(running.id, running.expiresAt, extendedTo);

        return { created: false, expiresAt: extendedTo, grantId: running.id };
      }

      let previousRoleId: null | number = null;
      if (input.slot === "primary") {
        if (user.roleId === input.roleId) {
          throw new RoleGrantError("already_has_role");
        }
        const [otherPrimary] = await tx
          .select(grantColumns)
          .from(core_users_role_grants)
          .where(
            and(
              eq(core_users_role_grants.userId, user.id),
              eq(core_users_role_grants.slot, "primary"),
              isNull(core_users_role_grants.endedAt),
            ),
          )
          .for("update")
          .limit(1);
        if (otherPrimary) {
          if (!input.replacePrimary) {
            throw new RoleGrantError("primary_grant_active");
          }
          await tx
            .update(core_users_role_grants)
            .set({
              endReason: "replaced",
              endedAt: now,
              endedById: input.createdById ?? null,
            })
            .where(eq(core_users_role_grants.id, otherPrimary.id));
          // The replaced grant's base role is still the one to come back to.
          previousRoleId = otherPrimary.previousRoleId;
        } else {
          previousRoleId = user.roleId;
        }
      } else {
        const [held] = await tx
          .select({ roleId: core_users_secondary_roles.roleId })
          .from(core_users_secondary_roles)
          .where(
            and(
              eq(core_users_secondary_roles.userId, user.id),
              eq(core_users_secondary_roles.roleId, input.roleId),
            ),
          )
          .limit(1);
        if (held || user.roleId === input.roleId) {
          throw new RoleGrantError("already_has_role");
        }
      }

      const [created] = await tx
        .insert(core_users_role_grants)
        .values({
          createdById: input.createdById ?? null,
          expiresAt,
          note: input.note ?? null,
          previousRoleId,
          roleId: input.roleId,
          slot: input.slot,
          source: input.source,
          sourceRef: input.sourceRef ?? null,
          startsAt: now,
          userId: user.id,
        })
        .returning({ id: core_users_role_grants.id });
      if (!created) throw new Error("Inserting a role grant returned no row.");

      if (input.slot === "primary") {
        await tx
          .update(core_users)
          .set({ roleId: input.roleId })
          .where(eq(core_users.id, user.id));
      } else {
        await tx.insert(core_users_secondary_roles).values({
          grantId: created.id,
          roleId: input.roleId,
          userId: user.id,
        });
      }

      await writeAuditLog(
        this.c,
        {
          action: "user.role_granted",
          changes:
            input.slot === "primary"
              ? { roleId: { from: user.roleId, to: input.roleId } }
              : { secondaryRoleIds: { to: [input.roleId] } },
          metadata: {
            expiresAt: expiresAt.toISOString(),
            grantId: created.id,
            slot: input.slot,
            source: input.source,
          },
          target: await this.auditTarget(tx, user.id),
        },
        tx,
      );

      await this.c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: expiresAt.toISOString(),
          grantId: created.id,
          roleName: await roleNotificationName(this.c, input.roleId),
        },
        idempotencyKey: `role-granted:${created.id}`,
        recipients: [user.id],
        tx,
        type: roleGrantedNotification,
      });

      await record(created.id, null, expiresAt);
      return { created: true, expiresAt, grantId: created.id };
    });

    await invalidateMemberRoles(this.c, input.userId);
    if ("replay" in result)
      return {
        extended: !result.created,
        grantId: result.grantId,
        expiresAt: result.expiresAt,
      };
    const payload = {
      expiresAt: result.expiresAt.toISOString(),
      grantId: result.grantId,
      roleId: input.roleId,
      userId: input.userId,
    };
    if (result.created) {
      await this.c.get("events").emit(roleGrantCreatedEvent, {
        ...payload,
        slot: input.slot,
        source: input.source,
      });
    } else {
      await this.c.get("events").emit(roleGrantExtendedEvent, payload);
    }

    return {
      expiresAt: result.expiresAt,
      extended: !result.created,
      grantId: result.grantId,
    };
  }

  /**
   * What {@link end} would change for the member if staff ended the grant now,
   * without writing anything: the role that comes back counts as added. Nothing
   * changes when the grant already ended. For permission checks before the
   * write.
   *
   * @throws {RoleGrantError} `grant_not_found`.
   */
  async previewEnd(grantId: number): Promise<RoleMembershipChange> {
    const [grant] = await this.db
      .select(grantColumns)
      .from(core_users_role_grants)
      .where(eq(core_users_role_grants.id, grantId))
      .limit(1);
    if (!grant) throw new RoleGrantError("grant_not_found");
    const held = grant.endedAt ? null : await this.readHeldRoles(grant.userId);
    if (!held) return { added: [], removed: [] };

    const plan = await this.planEnd(this.db, grant, {
      currentPrimaryRoleId: held.primary,
      reason: "revoked",
    });
    const before = new Set([
      held.primary,
      ...held.secondary.map(row => row.roleId),
    ]);
    const after = new Set([
      plan.setPrimaryRoleId ?? held.primary,
      ...held.secondary
        .filter(row => plan.secondary !== "remove" || row.grantId !== grant.id)
        .map(row => row.roleId),
    ]);

    return {
      added: [...after].filter(id => !before.has(id)),
      removed: [...before].filter(id => !after.has(id)),
    };
  }

  /**
   * What {@link extend} would change for the member, without writing anything.
   * An earlier end is {@link end} a little later, as nobody is asked when it
   * comes, so it counts as {@link previewEnd}. A later one puts off the role
   * that would come back, so it counts as {@link previewKeep}. For permission
   * checks before the write.
   *
   * @throws {RoleGrantError} `grant_not_found`.
   */
  async previewExtend(
    grantId: number,
    { expiresAt }: { days?: number; expiresAt?: Date },
  ): Promise<RoleMembershipChange> {
    const [grant] = await this.db
      .select({ expiresAt: core_users_role_grants.expiresAt })
      .from(core_users_role_grants)
      .where(eq(core_users_role_grants.id, grantId))
      .limit(1);
    if (!grant) throw new RoleGrantError("grant_not_found");

    return endsSooner(grant.expiresAt, expiresAt)
      ? await this.previewEnd(grantId)
      : await this.previewKeep(grantId);
  }

  /**
   * What {@link grant} would change for the member, without writing anything. A
   * primary grant takes the current primary role away, unless they also hold
   * that role as a secondary one, and puts off the role waiting under a
   * temporary one it replaces. A running grant of the same role only gets a
   * new end, see {@link previewExtend}. The granted role always counts as added:
   * an extension is more time in it. For permission checks before the write.
   */
  async previewGrant({
    expiresAt,
    roleId,
    slot,
    userId,
  }: Pick<
    GrantRoleInput,
    "expiresAt" | "roleId" | "slot" | "userId"
  >): Promise<RoleMembershipChange> {
    const [held, [running]] = await Promise.all([
      this.readHeldRoles(userId),
      this.db
        .select({ id: core_users_role_grants.id })
        .from(core_users_role_grants)
        .where(
          and(
            eq(core_users_role_grants.userId, userId),
            eq(core_users_role_grants.roleId, roleId),
            isNull(core_users_role_grants.endedAt),
          ),
        )
        .limit(1),
    ]);
    if (running) {
      const change = await this.previewExtend(running.id, { expiresAt });

      return { ...change, added: [roleId, ...change.added] };
    }
    if (slot === "secondary" || !held) return { added: [roleId], removed: [] };

    const replaced = await readRunningPrimaryGrant(this.db, userId);
    const { removed } = replaced
      ? await this.previewKeep(replaced.id)
      : { removed: [] };
    const keepsPrimary =
      held.primary === roleId ||
      held.secondary.some(row => row.roleId === held.primary);

    return {
      added: [roleId],
      removed: keepsPrimary ? removed : [held.primary, ...removed],
    };
  }

  /**
   * What keeping a temporary role would change for the member, without writing
   * anything: the role that {@link end} would bring back does not come. For
   * permission checks before the write.
   *
   * @throws {RoleGrantError} `grant_not_found`.
   */
  async previewKeep(grantId: number): Promise<RoleMembershipChange> {
    const { added } = await this.previewEnd(grantId);

    return { added: [], removed: added };
  }

  /**
   * Reminds members whose temporary role ends within
   * {@link ROLE_GRANT_REMIND_DAYS} days, once per grant (and again after it is
   * extended). Grants shorter than the reminder window are skipped.
   */
  async remindDue({ limit = 500 }: { limit?: number } = {}): Promise<number> {
    const now = new Date();
    const horizon = new Date(now.getTime() + ROLE_GRANT_REMIND_DAYS * DAY_MS);
    const due = await this.db
      .select(grantColumns)
      .from(core_users_role_grants)
      .where(
        and(
          isNull(core_users_role_grants.endedAt),
          isNull(core_users_role_grants.remindedAt),
          gt(core_users_role_grants.expiresAt, now),
          lte(core_users_role_grants.expiresAt, horizon),
          sql`${core_users_role_grants.expiresAt} - ${core_users_role_grants.startsAt} > make_interval(days => ${ROLE_GRANT_REMIND_DAYS})`,
        ),
      )
      .orderBy(asc(core_users_role_grants.expiresAt))
      .limit(limit);

    const names = await resolveRoleNames(
      this.c,
      due.map(grant => grant.roleId),
    );
    let sent = 0;
    for (const grant of due) {
      const claimed = await this.db
        .update(core_users_role_grants)
        .set({ remindedAt: now })
        .where(
          and(
            eq(core_users_role_grants.id, grant.id),
            isNull(core_users_role_grants.remindedAt),
          ),
        )
        .returning({ id: core_users_role_grants.id });
      if (claimed.length === 0) continue;

      await this.c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: grant.expiresAt?.toISOString() ?? null,
          grantId: grant.id,
          roleName: notificationNameOf(names, grant.roleId),
        },
        idempotencyKey: `role-expiring:${grant.id}:${grant.expiresAt?.getTime() ?? 0}`,
        recipients: [grant.userId],
        type: roleExpiringNotification,
      });
      sent += 1;
    }

    return sent;
  }

  /**
   * Changes a member's primary role "for good". While a temporary primary
   * role runs, this changes the base role it restores instead (`deferred`).
   * Pass the caller's transaction to write together with other changes.
   */
  async setBaseRole(
    tx: RoleGrantsDb,
    { roleId, userId }: { roleId: number; userId: number },
  ): Promise<"deferred" | "now"> {
    const running = await readRunningPrimaryGrant(tx, userId);
    if (running) {
      await tx
        .update(core_users_role_grants)
        .set({ previousRoleId: roleId })
        .where(eq(core_users_role_grants.id, running.id));

      return "deferred";
    }

    await tx
      .update(core_users)
      .set({ roleId })
      .where(eq(core_users.id, userId));

    return "now";
  }

  private get db(): Db {
    return this.c.get("db");
  }
}

export const unusedRenewal = (
  previousEnd: Date | null,
  endsAt: Date,
  current: Date | null,
  now: Date,
) =>
  !!previousEnd && previousEnd > now && endsAt.getTime() === current?.getTime();

/** Undo only a still-unused tail. Shared lock order with the grant and expiry paths. */
export const reverseRoleRenewal = async (
  c: Context<EnvVitNode>,
  userId: number,
  key: string,
) => {
  const reversed = await c.get("db").transaction(async tx => {
    await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .for("update");
    const [slice] = await tx
      .select()
      .from(slices)
      .where(and(eq(slices.key, key), eq(slices.userId, userId)))
      .for("update");
    if (!slice) return false;
    if (slice.reversedAt) return true;
    const [current] = await tx
      .select()
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.id, slice.grantId),
          eq(core_users_role_grants.userId, userId),
          eq(core_users_role_grants.roleId, slice.roleId),
          eq(core_users_role_grants.slot, "secondary"),
          isNull(core_users_role_grants.endedAt),
        ),
      )
      .for("update");
    const now = new Date();
    if (
      !current ||
      !unusedRenewal(slice.previousEnd, slice.endsAt, current.expiresAt, now)
    )
      return false;
    await tx
      .update(core_users_role_grants)
      .set({ expiresAt: slice.previousEnd, remindedAt: null })
      .where(eq(core_users_role_grants.id, current.id));
    await tx.update(slices).set({ reversedAt: now }).where(eq(slices.key, key));
    await writeAuditLog(
      c,
      {
        action: "user.role_renewal_reversed",
        target: { id: userId, type: "user" },
        metadata: { grantId: current.id, key },
      },
      tx,
    );
    return true;
  });
  if (reversed) await invalidateMemberRoles(c, userId);
  return reversed;
};
