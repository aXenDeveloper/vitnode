import type { SQL, SQLWrapper } from "drizzle-orm";
import type { Context } from "hono";

import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";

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
} from "@/database/users";
import {
  roleGrantCreatedEvent,
  roleGrantEndedEvent,
  roleGrantExtendedEvent,
} from "@/events/roles";
import { writeAuditLog } from "@/lib/audit/write";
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
 * still ahead, otherwise from now, so buying again never loses paid days.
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

export interface GrantRoleInput {
  /** Who did it; `null` for the system (a cron job, a payment). */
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

interface GrantRow {
  endedAt: Date | null;
  expiresAt: Date | null;
  id: number;
  previousRoleId: null | number;
  roleId: number;
  slot: RoleGrantSlot;
  startsAt: Date;
  userId: number;
}

const grantColumns = {
  endedAt: core_users_role_grants.endedAt,
  expiresAt: core_users_role_grants.expiresAt,
  id: core_users_role_grants.id,
  previousRoleId: core_users_role_grants.previousRoleId,
  roleId: core_users_role_grants.roleId,
  slot: core_users_role_grants.slot,
  startsAt: core_users_role_grants.startsAt,
  userId: core_users_role_grants.userId,
};

/**
 * SQL that is true when `roleId` carries staff powers: root, or an admin or
 * moderator permission entry. Promotions and the role store never hand these
 * out.
 */
export const isStaffRoleCondition = (roleId: number | SQLWrapper): SQL =>
  sql`(
    exists (select 1 from ${core_roles} where ${core_roles.id} = ${roleId} and ${core_roles.root} = true)
    or exists (select 1 from ${core_admin_permissions} where ${core_admin_permissions.roleId} = ${roleId})
    or exists (select 1 from ${core_moderators_permissions} where ${core_moderators_permissions.roleId} = ${roleId})
  )`;

/** `true` when the role is root or has any staff permission entry. */
export const isStaffRole = async (
  db: RoleGrantsDb,
  roleId: number,
): Promise<boolean> => {
  const [row] = await db
    .select({ staff: sql<boolean>`${isStaffRoleCondition(roleId)}` })
    .from(core_roles)
    .where(eq(core_roles.id, roleId))
    .limit(1);

  return row?.staff;
};

/**
 * Temporary roles: the only writer of `core_users.roleId` and
 * `core_users_secondary_roles` for roles that end on their own. Every change
 * clears the member's permission and session caches, writes an audit entry,
 * emits a `role.grant.*` event and notifies the member. Server-only.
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

  private async afterRoleChange(userId: number): Promise<void> {
    await Promise.all([
      invalidateAllStaffPermissions(this.c),
      invalidateSessionCacheForUser(this.c, userId),
    ]);
  }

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

  private async defaultRoleId(tx: RoleGrantsDb): Promise<number> {
    const [row] = await tx
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.default, true))
      .orderBy(asc(core_roles.id))
      .limit(1);
    if (!row) throw new Error("No default role is configured.");

    return row.id;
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

    const plan = planGrantEnd({
      currentPrimaryRoleId: user.roleId,
      defaultRoleId: await this.defaultRoleId(tx),
      grant,
      previousRoleUsable:
        grant.previousRoleId !== null &&
        (await this.assignableRole(tx, grant.previousRoleId)),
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
        target: {
          id: grant.userId,
          label: await this.userLabel(tx, grant.userId),
          type: "user",
        },
      },
      tx,
    );

    if (reason === "expired") {
      await this.c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: grant.expiresAt?.toISOString() ?? null,
          grantId: grant.id,
          roleName: await this.roleNameData(grant.roleId),
        },
        idempotencyKey: `role-expired:${grant.id}`,
        recipients: [grant.userId],
        tx,
        type: roleExpiredNotification,
      });
    }

    return { grant, plan };
  }

  private async roleNameData(
    roleId: number,
  ): Promise<{ languageCode: string; value: string }[]> {
    const names = await resolveRoleNames(this.c, [roleId]);

    return (names.get(roleId) ?? []).map(name => ({
      languageCode: name.languageCode,
      value: name.name,
    }));
  }

  private async userLabel(tx: RoleGrantsDb, userId: number): Promise<string> {
    const [row] = await tx
      .select({ name: core_users.name })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    return row?.name ?? String(userId);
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

    await this.afterRoleChange(result.grant.userId);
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
            `[role-grants] Ending grant ${id} failed: ${error instanceof Error ? error.message : String(error)}`,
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
    change: { days: number } | { expiresAt: Date },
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

      let expiresAt: Date;
      if ("days" in change) {
        if (
          !Number.isInteger(change.days) ||
          change.days < 1 ||
          change.days > ROLE_GRANT_MAX_DAYS
        ) {
          throw new RoleGrantError("invalid_expiry");
        }
        expiresAt = extendedExpiry({
          current: grant.expiresAt,
          days: change.days,
          now,
        });
      } else {
        if (change.expiresAt <= now) {
          throw new RoleGrantError("invalid_expiry");
        }
        expiresAt = change.expiresAt;
      }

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
          metadata: { grantId: grant.id, roleId: grant.roleId },
          target: {
            id: grant.userId,
            label: await this.userLabel(tx, grant.userId),
            type: "user",
          },
        },
        tx,
      );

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
  async grant(input: GrantRoleInput): Promise<GrantRoleResult> {
    const now = new Date();
    if (input.days === undefined && input.expiresAt === undefined) {
      throw new RoleGrantError("invalid_expiry");
    }
    if (
      input.days !== undefined &&
      (!Number.isInteger(input.days) ||
        input.days < 1 ||
        input.days > ROLE_GRANT_MAX_DAYS)
    ) {
      throw new RoleGrantError("invalid_expiry");
    }
    if (input.expiresAt !== undefined && input.expiresAt <= now) {
      throw new RoleGrantError("invalid_expiry");
    }

    const resolveExpiry = (current: Date | null): Date => {
      if (input.days !== undefined) {
        return extendedExpiry({ current, days: input.days, now });
      }
      if (input.expiresAt) return input.expiresAt;
      throw new RoleGrantError("invalid_expiry");
    };

    const result = await this.db.transaction(async tx => {
      const [user] = await tx
        .select({ id: core_users.id, roleId: core_users.roleId })
        .from(core_users)
        .where(eq(core_users.id, input.userId))
        .for("update")
        .limit(1);
      if (!user) throw new RoleGrantError("user_not_found");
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
        const expiresAt = resolveExpiry(running.expiresAt);
        await tx
          .update(core_users_role_grants)
          .set({ expiresAt, remindedAt: null })
          .where(eq(core_users_role_grants.id, running.id));
        await writeAuditLog(
          this.c,
          {
            action: "user.role_grant_extended",
            changes: {
              expiresAt: {
                from: running.expiresAt.toISOString(),
                to: expiresAt.toISOString(),
              },
            },
            metadata: {
              grantId: running.id,
              roleId: input.roleId,
              source: input.source,
            },
            target: {
              id: user.id,
              label: await this.userLabel(tx, user.id),
              type: "user",
            },
          },
          tx,
        );

        return {
          created: false,
          expiresAt,
          grantId: running.id,
          userId: user.id,
        } as const;
      }

      const expiresAt = resolveExpiry(null);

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
          target: {
            id: user.id,
            label: await this.userLabel(tx, user.id),
            type: "user",
          },
        },
        tx,
      );

      await this.c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: expiresAt.toISOString(),
          grantId: created.id,
          roleName: await this.roleNameData(input.roleId),
        },
        idempotencyKey: `role-granted:${created.id}`,
        recipients: [user.id],
        tx,
        type: roleGrantedNotification,
      });

      return {
        created: true,
        expiresAt,
        grantId: created.id,
        userId: user.id,
      } as const;
    });

    await this.afterRoleChange(result.userId);
    if (result.created) {
      await this.c.get("events").emit(roleGrantCreatedEvent, {
        expiresAt: result.expiresAt.toISOString(),
        grantId: result.grantId,
        roleId: input.roleId,
        slot: input.slot,
        source: input.source,
        userId: result.userId,
      });
    } else {
      await this.c.get("events").emit(roleGrantExtendedEvent, {
        expiresAt: result.expiresAt.toISOString(),
        grantId: result.grantId,
        roleId: input.roleId,
        userId: result.userId,
      });
    }

    return {
      expiresAt: result.expiresAt,
      extended: !result.created,
      grantId: result.grantId,
    };
  }

  /** A member's running grants, soonest to end first. */
  async listActive(userId: number) {
    return await this.db
      .select({
        ...grantColumns,
        source: core_users_role_grants.source,
        sourceRef: core_users_role_grants.sourceRef,
        note: core_users_role_grants.note,
      })
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.userId, userId),
          isNull(core_users_role_grants.endedAt),
          or(
            isNull(core_users_role_grants.expiresAt),
            gt(core_users_role_grants.expiresAt, new Date()),
          ),
        ),
      )
      .orderBy(asc(core_users_role_grants.expiresAt));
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
          roleName: await this.roleNameData(grant.roleId),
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
    const [running] = await tx
      .select({ id: core_users_role_grants.id })
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.userId, userId),
          eq(core_users_role_grants.slot, "primary"),
          isNull(core_users_role_grants.endedAt),
        ),
      )
      .limit(1);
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
