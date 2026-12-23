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

interface NewSanction {
  actor: SanctionActor;
  /** `null` until somebody lifts it. */
  endsAt: Date | null;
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
 * @throws {SanctionError} `self`, `root_user`, `not_found` or `invalid_end`.
 */
export const insertAccountSanction = async (
  tx: Db,
  input: NewAccountSanction,
): Promise<typeof core_moderation_sanctions.$inferSelect> => {
  const { actor, threshold, userId } = input;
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
      idempotencyKey: input.idempotencyKey ?? null,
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
 * @throws {SanctionError} `not_found`, `guest_role`, `root_role`, `own_role` or
 * `invalid_end`.
 */
export const insertRoleSanction = async (
  tx: Db,
  input: NewRoleSanction,
): Promise<typeof core_moderation_role_sanctions.$inferSelect> => {
  const { actor, roleId } = input;
  const period = periodOf(input);
  await lockSanctionableRole(tx, { actor, roleId });

  const [row] = await tx
    .insert(core_moderation_role_sanctions)
    .values({
      ...period,
      createdById: actorIdOf(actor),
      idempotencyKey: input.idempotencyKey ?? null,
      reason: reasonOf(input),
      roleId,
      type: input.type,
    })
    .returning();

  return row;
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
