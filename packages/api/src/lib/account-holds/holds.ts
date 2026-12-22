import type { Context } from "hono";

import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { AuditActor } from "@/lib/audit/context";

import { core_users_deletions } from "@/database/account-deletions";
import { core_user_account_holds } from "@/database/account-holds";
import { core_mfa_challenges } from "@/database/mfa";
import { core_users_passkey_challenges } from "@/database/passkeys";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_secondary_roles,
  core_users_sso_operations,
} from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { userHoldPlacedEvent, userHoldReleasedEvent } from "@/events/users";
import { AUDIT_SYSTEM_ACTOR } from "@/lib/audit/context";
import { writeAuditLog } from "@/lib/audit/write";
import { describeError } from "@/lib/error-details";
import { revokeAccountRecoveryTokens } from "@/lib/recovery-tokens";
import {
  ACCOUNT_HOLD_HISTORY_LIMIT,
  ACCOUNT_HOLD_MANUAL_REASONS,
  type AccountHoldReason,
} from "@/lib/shared/account-holds";
import {
  deleteSessionRows,
  finishSessionRevocation,
} from "@/models/session-revoke";

import { holdInForceSince, isAccountHeld } from "./auth-state";

type Db = Omit<Context["var"]["db"], "$client">;

/** Who places or releases a hold. Decided by server code, never by a request body. */
export type AccountHoldActor =
  | { type: "staff"; userId: number }
  | { type: "system" };

export type AccountHoldErrorCode =
  /** The staff member is on hold themselves by now. */
  | "actor_held"
  | "already_held"
  | "invalid_expiry"
  | "last_root"
  | "not_active"
  | "not_found"
  | "self"
  | "user_not_found";

/** A hold could not be placed or released. Nothing was written. */
export class AccountHoldError extends Error {
  constructor(code: AccountHoldErrorCode) {
    super(code);
    this.name = "AccountHoldError";
    this.code = code;
  }

  readonly code: AccountHoldErrorCode;
}

type HoldRow = typeof core_user_account_holds.$inferSelect;

// Every placement and release takes this lock before the member's row, so two
// administrators holding each other cannot both pass the checks below.
const HOLDS_LOCK_KEY = "core_user_account_holds";

const lockTarget = async (
  tx: Db,
  { actor, userId }: { actor: AccountHoldActor; userId: number },
): Promise<void> => {
  if (actor.type === "staff" && actor.userId === userId) {
    throw new AccountHoldError("self");
  }

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${HOLDS_LOCK_KEY}))`,
  );
  const [user] = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  if (!user) throw new AccountHoldError("user_not_found");
  if (actor.type === "staff" && (await isAccountHeld(tx, actor.userId))) {
    throw new AccountHoldError("actor_held");
  }
};

/** Members holding a root role, as their primary or a secondary one. */
const listRootUserIds = async (tx: Db): Promise<number[]> => {
  const rows = await tx
    .selectDistinct({ id: core_users.id })
    .from(core_users)
    .leftJoin(
      core_users_secondary_roles,
      eq(core_users_secondary_roles.userId, core_users.id),
    )
    .innerJoin(
      core_roles,
      and(
        eq(core_roles.root, true),
        or(
          eq(core_roles.id, core_users.roleId),
          eq(core_roles.id, core_users_secondary_roles.roleId),
        ),
      ),
    );

  return rows.map(row => row.id);
};

/**
 * Refuses to hold the last root administrator who could still sign in: one who
 * is not on hold, suspended or waiting to be erased.
 */
const assertAnotherRootRemains = async (
  tx: Db,
  userId: number,
  now: Date,
): Promise<void> => {
  const rootIds = await listRootUserIds(tx);
  if (!rootIds.includes(userId)) return;

  const others = rootIds.filter(id => id !== userId);
  if (others.length === 0) throw new AccountHoldError("last_root");

  const [held, suspended, leaving] = await Promise.all([
    tx
      .select({ userId: core_user_account_holds.userId })
      .from(core_user_account_holds)
      .where(
        and(
          inArray(core_user_account_holds.userId, others),
          holdInForceSince(now),
        ),
      ),
    tx
      .select({ userId: core_moderation_sanctions.userId })
      .from(core_moderation_sanctions)
      .where(
        and(
          inArray(core_moderation_sanctions.userId, others),
          eq(core_moderation_sanctions.type, "suspension"),
          isNull(core_moderation_sanctions.revokedAt),
          lte(core_moderation_sanctions.startsAt, now),
          or(
            isNull(core_moderation_sanctions.endsAt),
            gt(core_moderation_sanctions.endsAt, now),
          ),
        ),
      ),
    tx
      .select({ userId: core_users_deletions.userId })
      .from(core_users_deletions)
      .where(
        and(
          inArray(core_users_deletions.userId, others),
          inArray(core_users_deletions.status, ["pending", "failed"]),
        ),
      ),
  ]);
  const unusable = new Set(
    [...held, ...suspended, ...leaving].map(row => row.userId),
  );
  if (others.every(id => unusable.has(id))) {
    throw new AccountHoldError("last_root");
  }
};

/** Sign-ins, links and provider round trips that began before the hold. */
const deletePendingProofs = async (tx: Db, userId: number): Promise<void> => {
  await revokeAccountRecoveryTokens(tx, userId);
  await tx
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.userId, userId));
  await tx
    .delete(core_users_passkey_challenges)
    .where(eq(core_users_passkey_challenges.userId, userId));
  await tx
    .delete(core_users_sso_operations)
    .where(eq(core_users_sso_operations.userId, userId));
};

const bumpAuthRevision = async (tx: Db, userId: number): Promise<void> => {
  await tx
    .update(core_users)
    .set({ authRevision: sql`${core_users.authRevision} + 1` })
    .where(eq(core_users.id, userId));
};

export interface PlaceAccountHoldInput {
  actor: AccountHoldActor;
  /** `null` until released. Refused for a reason that needs a manual release. */
  expiresAt?: Date | null;
  /** For staff only: never leaves the AdminCP. */
  note?: null | string;
  reason: AccountHoldReason;
  userId: number;
}

/**
 * Places a hold inside the caller's transaction: writes it, raises the
 * account's auth revision, deletes every user and AdminCP session, and drops
 * pending recovery links, second-factor and passkey challenges and provider
 * round trips. The password, second factors, passkeys and provider connections
 * stay.
 *
 * For trusted server code that brings its own transaction, such as an offline
 * import with `actor: { type: "system" }`. It writes no audit entry and emits
 * nothing, and the caller must pass `revoked` to `finishSessionRevocation`
 * after the commit when an API is running. Everything else uses
 * {@link placeAccountHold}. Server-only.
 *
 * @throws {AccountHoldError}
 */
export const insertAccountHold = async (
  tx: Db,
  {
    actor,
    expiresAt = null,
    note = null,
    reason,
    userId,
  }: PlaceAccountHoldInput,
) => {
  await lockTarget(tx, { actor, userId });

  const now = new Date();
  if (
    expiresAt &&
    (expiresAt <= now || ACCOUNT_HOLD_MANUAL_REASONS.includes(reason))
  ) {
    throw new AccountHoldError("invalid_expiry");
  }
  const [duplicate] = await tx
    .select({ id: core_user_account_holds.id })
    .from(core_user_account_holds)
    .where(
      and(
        eq(core_user_account_holds.userId, userId),
        eq(core_user_account_holds.reason, reason),
        holdInForceSince(now),
      ),
    )
    .limit(1);
  if (duplicate) throw new AccountHoldError("already_held");
  await assertAnotherRootRemains(tx, userId, now);

  const [hold] = await tx
    .insert(core_user_account_holds)
    .values({
      createdAt: now,
      createdById: actor.type === "staff" ? actor.userId : null,
      expiresAt,
      note,
      reason,
      source: actor.type,
      userId,
    })
    .returning();
  await bumpAuthRevision(tx, userId);
  await deletePendingProofs(tx, userId);

  return { hold, revoked: await deleteSessionRows(tx, { userId }) };
};

const auditActorOf = (actor: AccountHoldActor): AuditActor =>
  actor.type === "staff" ? actor : AUDIT_SYSTEM_ACTOR;

const actorIdOf = (actor: AccountHoldActor): null | number =>
  actor.type === "staff" ? actor.userId : null;

const CLEANUP_ATTEMPTS = 3;

/**
 * Clears caches, sockets, presence and push for sessions the hold already
 * deleted. The hold is committed by now and every request checks the database,
 * so a failure is retried and logged, never reported as a failed hold.
 */
const finishRevocation = async (
  c: Context,
  revoked: Awaited<ReturnType<typeof deleteSessionRows>>,
): Promise<void> => {
  for (let attempt = 1; ; attempt++) {
    try {
      await finishSessionRevocation(c, revoked);

      return;
    } catch (error) {
      if (attempt < CLEANUP_ATTEMPTS) continue;
      // The step that failed may have come before the sockets were closed.
      c.get("realtime")?.closeUserConnections(revoked.scope.userId);
      await c
        .get("log")
        ?.error(
          `Account hold: clean-up after revoking the sessions of user ${revoked.scope.userId} failed. ${describeError(error)}`,
        );

      return;
    }
  }
};

/**
 * Puts an account on hold: the member is signed out everywhere and no method
 * signs them in again until every hold is released or over. Written, audited
 * and enforced in one transaction; caches, sockets and events follow the
 * commit. Independent of suspensions, deletion requests and email verification.
 * Server-only.
 *
 * @throws {AccountHoldError} Nothing was changed.
 *
 * @example
 * ```ts
 * await placeAccountHold(c, {
 *   actor: { type: "staff", userId: admin.id },
 *   reason: "security",
 *   userId: 42,
 * });
 * ```
 */
export const placeAccountHold = async (
  c: Context,
  input: PlaceAccountHoldInput,
): Promise<HoldRow> => {
  const { hold, revoked } = await c.get("db").transaction(async tx => {
    const placed = await insertAccountHold(tx, input);
    await writeAuditLog(
      c,
      {
        action: "user.hold_placed",
        actor: auditActorOf(input.actor),
        metadata: {
          expiresAt: placed.hold.expiresAt?.toISOString() ?? null,
          holdId: placed.hold.id,
          reason: placed.hold.reason,
        },
        target: { id: input.userId, type: "user" },
      },
      tx,
    );

    return placed;
  });

  await finishRevocation(c, revoked);
  await c.get("events").emit(userHoldPlacedEvent, {
    actorId: actorIdOf(input.actor),
    expiresAt: hold.expiresAt?.toISOString() ?? null,
    holdId: hold.id,
    placedAt: hold.createdAt.toISOString(),
    userId: hold.userId,
  });

  return hold;
};

/**
 * Releases one hold and leaves any other in place. Restores nothing but the
 * chance to sign in afresh: old sessions, links and half-finished sign-ins stay
 * invalid, and suspensions, a scheduled deletion and email verification are
 * not touched. Server-only.
 *
 * @throws {AccountHoldError} Nothing was changed. `not_found` for a hold of
 * another account, `not_active` for one already released or over.
 */
export const releaseAccountHold = async (
  c: Context,
  {
    actor,
    holdId,
    userId,
  }: { actor: AccountHoldActor; holdId: number; userId: number },
): Promise<void> => {
  const releasedAt = await c.get("db").transaction(async tx => {
    await lockTarget(tx, { actor, userId });

    const now = new Date();
    const own = and(
      eq(core_user_account_holds.id, holdId),
      eq(core_user_account_holds.userId, userId),
    );
    const [hold] = await tx
      .select({ reason: core_user_account_holds.reason })
      .from(core_user_account_holds)
      .where(own)
      .limit(1);
    if (!hold) throw new AccountHoldError("not_found");

    const [released] = await tx
      .update(core_user_account_holds)
      .set({
        releasedAt: now,
        releasedById: actorIdOf(actor),
        releaseSource: actor.type,
      })
      .where(and(own, holdInForceSince(now)))
      .returning({ id: core_user_account_holds.id });
    if (!released) throw new AccountHoldError("not_active");

    await bumpAuthRevision(tx, userId);
    await writeAuditLog(
      c,
      {
        action: "user.hold_released",
        actor: auditActorOf(actor),
        metadata: { holdId, reason: hold.reason },
        target: { id: userId, type: "user" },
      },
      tx,
    );

    return now;
  });

  await c.get("events").emit(userHoldReleasedEvent, {
    actorId: actorIdOf(actor),
    holdId,
    releasedAt: releasedAt.toISOString(),
    userId,
  });
};

/** Which of `userIds` are on hold now, in one query. Server-only. */
export const findHeldUserIds = async (
  c: Context,
  userIds: readonly number[],
): Promise<Set<number>> => {
  if (userIds.length === 0) return new Set();
  const rows = await c
    .get("db")
    .selectDistinct({ userId: core_user_account_holds.userId })
    .from(core_user_account_holds)
    .where(
      and(
        inArray(core_user_account_holds.userId, userIds),
        holdInForceSince(new Date()),
      ),
    );

  return new Set(rows.map(row => row.userId));
};

const placedBy = alias(core_users, "hold_placed_by");
const releasedBy = alias(core_users, "hold_released_by");

/**
 * An account's active holds, oldest first, and its latest ended ones - private
 * notes and staff names included, for the AdminCP only. Server-only.
 */
export const listAccountHolds = async (c: Context, userId: number) => {
  const now = new Date();
  const holds = core_user_account_holds;
  const select = () =>
    c
      .get("db")
      .select({
        createdAt: holds.createdAt,
        expiresAt: holds.expiresAt,
        id: holds.id,
        note: holds.note,
        placedById: placedBy.id,
        placedByName: placedBy.name,
        reason: holds.reason,
        releasedAt: holds.releasedAt,
        releasedById: releasedBy.id,
        releasedByName: releasedBy.name,
        releaseSource: holds.releaseSource,
        source: holds.source,
      })
      .from(holds)
      .leftJoin(placedBy, eq(placedBy.id, holds.createdById))
      .leftJoin(releasedBy, eq(releasedBy.id, holds.releasedById));

  const [active, history] = await Promise.all([
    select()
      .where(and(eq(holds.userId, userId), holdInForceSince(now)))
      .orderBy(asc(holds.createdAt), asc(holds.id)),
    select()
      .where(
        and(
          eq(holds.userId, userId),
          or(lte(holds.releasedAt, now), lte(holds.expiresAt, now)),
        ),
      )
      .orderBy(desc(holds.createdAt), desc(holds.id))
      .limit(ACCOUNT_HOLD_HISTORY_LIMIT),
  ]);
  const staffOf = (id: null | number, name: null | string) =>
    id === null || name === null ? null : { id, name };
  type Row = (typeof active)[number];
  const toView = ({
    placedById,
    placedByName,
    releasedById,
    releasedByName,
    releaseSource,
    source,
    ...hold
  }: Row) => ({
    ...hold,
    placedBy: {
      source,
      user: staffOf(placedById, placedByName),
    },
    releasedBy: releaseSource
      ? {
          source: releaseSource,
          user: staffOf(releasedById, releasedByName),
        }
      : null,
  });

  return { active: active.map(toView), history: history.map(toView) };
};
