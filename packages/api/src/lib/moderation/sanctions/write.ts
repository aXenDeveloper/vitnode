import type { Context } from "hono";

import { and, eq, isNull } from "drizzle-orm";

import type {
  SanctionSource,
  SanctionThresholdSnapshot,
  SanctionType,
} from "@/lib/moderation/warnings";

import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";

import { WARNING_LIMITS } from "../warnings";
import { findRootHolders } from "./load";

type Db = Omit<Context["var"]["db"], "$client">;
type AccountSanctionRow = typeof core_moderation_sanctions.$inferSelect;
type RoleSanctionRow = typeof core_moderation_role_sanctions.$inferSelect;

/** Who applies a sanction. Decided by server code, never by a request body. */
export type SanctionActor =
  | { type: "staff"; userId: number }
  | { type: "system" };

export type SanctionErrorCode =
  | "guest_role"
  | "invalid_end"
  | "not_found"
  /** The staff member holds the role themselves. */
  | "own_role"
  | "root_role"
  /** The member holds a root role. */
  | "root_user"
  | "self";

/** A sanction could not be written. Nothing was changed. */
export class SanctionError extends Error {
  constructor(code: SanctionErrorCode) {
    super(code);
    this.name = "SanctionError";
    this.code = code;
  }

  readonly code: SanctionErrorCode;
}

/**
 * A system request key that cannot be used. Nothing was written.
 *
 * - `invalid_key`: not `source:operation`, or longer than 255 characters.
 * - `conflict`: `sanctionId` was applied with the same key for another member
 *   or role, or with another type, period, reason or source.
 */
export class SanctionRequestError extends Error {
  constructor(
    code: "conflict" | "invalid_key",
    { requestKey, sanctionId }: { requestKey: string; sanctionId?: number },
  ) {
    super(`${code}: ${requestKey}`);
    this.name = "SanctionRequestError";
    this.code = code;
    this.sanctionId = sanctionId ?? null;
  }

  readonly code: "conflict" | "invalid_key";
  readonly sanctionId: null | number;
}

interface NewSanction {
  actor: SanctionActor;
  /** `null` until somebody lifts it. */
  endsAt: Date | null;
  /**
   * Unique for each staff member. With the system as the actor it is stored
   * apart, as the `requestKey` of {@link applySystemAccountSanction}.
   */
  idempotencyKey?: null | string;
  /** For staff only. */
  reason?: null | string;
  /** Defaults to now. A later start applies by itself when it comes. */
  startsAt?: Date;
  type: SanctionType;
}

const actorIdOf = (actor: SanctionActor): null | number =>
  actor.type === "staff" ? actor.userId : null;

/** An empty reason is none. */
const reasonOf = ({ reason }: NewSanction): null | string => {
  const text = reason?.trim() ?? "";

  return text === "" ? null : text;
};

const MAX_DURATION_MS = WARNING_LIMITS.maxDurationHours * 60 * 60 * 1000;

const periodOf = ({ endsAt, startsAt }: NewSanction) => {
  const now = new Date();
  const start = startsAt ?? now;
  if (
    endsAt &&
    !(
      endsAt > start &&
      endsAt > now &&
      // A minute of slack for the clock of the form that sent the longest one.
      endsAt.getTime() - now.getTime() <= MAX_DURATION_MS + 60_000
    )
  ) {
    throw new SanctionError("invalid_end");
  }

  return { createdAt: now, endsAt, startsAt: start };
};

/** The source of the operation, a colon, and what tells it from the others. */
const REQUEST_KEY = /^[a-z0-9][a-z0-9._-]*:\S+$/i;

const assertRequestKey = (requestKey: string): void => {
  if (
    !REQUEST_KEY.test(requestKey) ||
    requestKey.length > WARNING_LIMITS.systemRequestKeyMaxLength
  ) {
    throw new SanctionRequestError("invalid_key", { requestKey });
  }
};

interface AppliedSanction {
  createdAt: Date;
  endsAt: Date | null;
  id: number;
  reason: null | string;
  startsAt: Date;
  type: SanctionType;
}

/**
 * Whether `row` is what `input` asks for. One applied without a `startsAt`
 * started when it was written, so only a request without one repeats it - or
 * one that names that very moment.
 */
const isSameRequest = (row: AppliedSanction, input: NewSanction): boolean =>
  row.type === input.type &&
  row.reason === reasonOf(input) &&
  (row.endsAt?.getTime() ?? null) === (input.endsAt?.getTime() ?? null) &&
  row.startsAt.getTime() === (input.startsAt ?? row.createdAt).getTime();

export interface AppliedSystemSanction<TRow> {
  /** The operation was done before: write no audit entry and send nothing. */
  duplicate: boolean;
  row: TRow;
}

/** The first result of a repeated operation. */
const repeated = <TRow extends AppliedSanction>(
  row: TRow,
  same: boolean,
  requestKey: string,
): AppliedSystemSanction<TRow> => {
  if (!same) {
    throw new SanctionRequestError("conflict", {
      requestKey,
      sanctionId: row.id,
    });
  }

  return { duplicate: true, row };
};

export interface NewAccountSanction extends NewSanction {
  source?: SanctionSource;
  /** What a warning's threshold created it from. */
  threshold?: {
    id: number;
    snapshot: SanctionThresholdSnapshot;
    warningId: number;
  };
  userId: number;
}

/**
 * Writes a sanction on one account inside the caller's transaction, after
 * locking the member's row - see `lockContentAuthorStanding` for the lock order.
 *
 * For trusted server code: it checks no permission, writes no audit entry and
 * sends nothing. After the commit call `forgetSuspension`, with `disconnect`
 * for a suspension. Everything else uses the ModCP. Server-only.
 *
 * With the system as the actor and an `idempotencyKey`, a repeated call returns
 * the first row and does not say so. Use {@link applySystemAccountSanction} to
 * tell the two apart.
 *
 * @throws {SanctionError} `self`, `root_user`, `not_found` or `invalid_end`.
 */
export const insertAccountSanction = async (
  tx: Db,
  input: NewAccountSanction,
): Promise<AccountSanctionRow> => {
  const { actor, idempotencyKey, threshold, userId } = input;
  if (actor.type === "system" && typeof idempotencyKey === "string") {
    if (threshold) {
      throw new Error("A threshold's sanction is told by its warning.");
    }
    const { row } = await applySystemAccountSanction(tx, {
      ...input,
      requestKey: idempotencyKey,
    });

    return row;
  }
  if (actor.type === "staff" && actor.userId === userId) {
    throw new SanctionError("self");
  }
  const period = periodOf(input);
  const [user] = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  if (!user) throw new SanctionError("not_found");
  if ((await findRootHolders(tx, [userId])).has(userId)) {
    throw new SanctionError("root_user");
  }

  const [row] = await tx
    .insert(core_moderation_sanctions)
    .values({
      ...period,
      createdById: actorIdOf(actor),
      idempotencyKey: idempotencyKey ?? null,
      reason: reasonOf(input),
      source: input.source ?? "manual",
      thresholdId: threshold?.id ?? null,
      thresholdSnapshot: threshold?.snapshot ?? null,
      type: input.type,
      userId,
      warningId: threshold?.warningId ?? null,
    })
    .returning();

  return row;
};

/** A sanction the system applies and may have to apply again. */
interface SystemRequest {
  endsAt: Date | null;
  reason?: null | string;
  /**
   * Names the operation for good, as `source:operation`, such as
   * `ips4:member-1042:mod-queue`. The same on every run, also after a restart.
   * Never take it from a request.
   */
  requestKey: string;
  startsAt?: Date;
  type: SanctionType;
}

export interface SystemAccountSanction extends SystemRequest {
  source?: SanctionSource;
  userId: number;
}

/**
 * Applies a sanction to an account in the system's name, once for each
 * `requestKey`, inside the caller's transaction. For imports and other work that
 * may run again: a repeated call returns the first row with `duplicate: true`,
 * also when it has ended or was lifted since, and changes nothing about it.
 *
 * Give the dates of the source, not ones counted from now: another date is
 * another operation. Otherwise like {@link insertAccountSanction}: the caller
 * writes the audit entry and calls `forgetSuspension`, unless `duplicate`.
 * Server-only.
 *
 * @throws {SanctionError} `root_user`, `not_found` or `invalid_end`.
 * @throws {SanctionRequestError} `invalid_key` or `conflict`.
 */
export const applySystemAccountSanction = async (
  tx: Db,
  { requestKey, ...request }: SystemAccountSanction,
): Promise<AppliedSystemSanction<AccountSanctionRow>> => {
  assertRequestKey(requestKey);
  const { source = "manual", type, userId } = request;
  const input: NewSanction = { ...request, actor: { type: "system" } };
  const table = core_moderation_sanctions;
  const findFirst = async () => {
    const [row] = await tx
      .select()
      .from(table)
      .where(eq(table.systemRequestKey, requestKey))
      .limit(1);

    return row
      ? repeated(
          row,
          row.userId === userId &&
            row.source === source &&
            isSameRequest(row, input),
          requestKey,
        )
      : null;
  };

  const [user] = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  // Under the member's lock, and before the period is checked: the first one may
  // be over by now.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const first = await findFirst();
  if (first) return first;
  const period = periodOf(input);
  if (!user) throw new SanctionError("not_found");
  if ((await findRootHolders(tx, [userId])).has(userId)) {
    throw new SanctionError("root_user");
  }

  const [row] = await tx
    .insert(table)
    .values({
      ...period,
      reason: reasonOf(input),
      source,
      systemRequestKey: requestKey,
      type,
      userId,
    })
    .onConflictDoNothing({ target: table.systemRequestKey })
    .returning();
  if (row) return { duplicate: false, row };

  // Another transaction used the key for somebody else and has committed.
  const other = await findFirst();
  if (!other) throw new SanctionRequestError("conflict", { requestKey });

  return other;
};

export interface NewRoleSanction extends NewSanction {
  roleId: number;
}

/** Locks a role that may carry sanctions, and refuses one that may not. */
export const lockSanctionableRole = async (
  tx: Db,
  { actor, roleId }: { actor: SanctionActor; roleId: number },
): Promise<void> => {
  const [role] = await tx
    .select({ guest: core_roles.guest, root: core_roles.root })
    .from(core_roles)
    .where(eq(core_roles.id, roleId))
    .for("update");
  if (!role) throw new SanctionError("not_found");
  if (role.guest) throw new SanctionError("guest_role");
  if (role.root) throw new SanctionError("root_role");
  if (actor.type !== "staff") return;

  const held = await tx
    .select({
      primary: core_users.roleId,
      secondary: core_users_secondary_roles.roleId,
    })
    .from(core_users)
    .leftJoin(
      core_users_secondary_roles,
      eq(core_users_secondary_roles.userId, core_users.id),
    )
    .where(eq(core_users.id, actor.userId));
  if (held.some(row => row.primary === roleId || row.secondary === roleId)) {
    throw new SanctionError("own_role");
  }
};

/**
 * Writes a sanction on a role inside the caller's transaction, after locking
 * the role's row. One row, however many members hold the role.
 *
 * For trusted server code: it checks no permission, writes no audit entry and
 * sends nothing. After the commit of a suspension call
 * `disconnectRoleMembers`. Everything else uses the AdminCP. Server-only.
 *
 * With the system as the actor and an `idempotencyKey`, a repeated call returns
 * the first row and does not say so. Use {@link applySystemRoleSanction} to tell
 * the two apart.
 *
 * @throws {SanctionError} `not_found`, `guest_role`, `root_role`, `own_role` or
 * `invalid_end`.
 */
export const insertRoleSanction = async (
  tx: Db,
  input: NewRoleSanction,
): Promise<RoleSanctionRow> => {
  const { actor, idempotencyKey, roleId } = input;
  if (actor.type === "system" && typeof idempotencyKey === "string") {
    const { row } = await applySystemRoleSanction(tx, {
      ...input,
      requestKey: idempotencyKey,
    });

    return row;
  }
  const period = periodOf(input);
  await lockSanctionableRole(tx, { actor, roleId });

  const [row] = await tx
    .insert(core_moderation_role_sanctions)
    .values({
      ...period,
      createdById: actorIdOf(actor),
      idempotencyKey: idempotencyKey ?? null,
      reason: reasonOf(input),
      roleId,
      type: input.type,
    })
    .returning();

  return row;
};

export interface SystemRoleSanction extends SystemRequest {
  roleId: number;
}

/**
 * {@link applySystemAccountSanction} for a role. Its keys are apart from those
 * of accounts. After the commit of a suspension call `disconnectRoleMembers`,
 * unless `duplicate`. Server-only.
 *
 * @throws {SanctionError} `not_found`, `guest_role`, `root_role` or
 * `invalid_end`.
 * @throws {SanctionRequestError} `invalid_key` or `conflict`.
 */
export const applySystemRoleSanction = async (
  tx: Db,
  { requestKey, ...request }: SystemRoleSanction,
): Promise<AppliedSystemSanction<RoleSanctionRow>> => {
  assertRequestKey(requestKey);
  const { roleId, type } = request;
  const input: NewSanction = { ...request, actor: { type: "system" } };
  const table = core_moderation_role_sanctions;
  const findFirst = async () => {
    const [row] = await tx
      .select()
      .from(table)
      .where(eq(table.systemRequestKey, requestKey))
      .limit(1);

    return row
      ? repeated(
          row,
          row.roleId === roleId && isSameRequest(row, input),
          requestKey,
        )
      : null;
  };

  await tx
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(eq(core_roles.id, roleId))
    .for("update");
  const first = await findFirst();
  if (first) return first;
  const period = periodOf(input);
  await lockSanctionableRole(tx, { actor: input.actor, roleId });

  const [row] = await tx
    .insert(table)
    .values({
      ...period,
      reason: reasonOf(input),
      roleId,
      systemRequestKey: requestKey,
      type,
    })
    .onConflictDoNothing({ target: table.systemRequestKey })
    .returning();
  if (row) return { duplicate: false, row };

  const other = await findFirst();
  if (!other) throw new SanctionRequestError("conflict", { requestKey });

  return other;
};

const revocation = (revokedById: number, reason: string) => ({
  revokedAt: new Date(),
  revokedById,
  revokeReason: reason.trim(),
});

/**
 * Lifts one sanction of one account. `null` when it is already lifted, so two
 * requests at once lift it - and tell about it - once.
 */
export const liftAccountSanction = async (
  tx: Db,
  {
    id,
    reason,
    revokedById,
    userId,
  }: { id: number; reason: string; revokedById: number; userId: number },
): Promise<null | typeof core_moderation_sanctions.$inferSelect> => {
  await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
  const [row] = await tx
    .update(core_moderation_sanctions)
    .set(revocation(revokedById, reason))
    .where(
      and(
        eq(core_moderation_sanctions.id, id),
        eq(core_moderation_sanctions.userId, userId),
        isNull(core_moderation_sanctions.revokedAt),
      ),
    )
    .returning();

  return row ?? null;
};

/** {@link liftAccountSanction} for a role. The role must be locked already. */
export const liftRoleSanction = async (
  tx: Db,
  {
    id,
    reason,
    revokedById,
    roleId,
  }: { id: number; reason: string; revokedById: number; roleId: number },
): Promise<null | typeof core_moderation_role_sanctions.$inferSelect> => {
  const [row] = await tx
    .update(core_moderation_role_sanctions)
    .set(revocation(revokedById, reason))
    .where(
      and(
        eq(core_moderation_role_sanctions.id, id),
        eq(core_moderation_role_sanctions.roleId, roleId),
        isNull(core_moderation_role_sanctions.revokedAt),
      ),
    )
    .returning();

  return row ?? null;
};
