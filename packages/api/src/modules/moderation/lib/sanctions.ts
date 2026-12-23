import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { ModeratorContext } from "@/lib/moderation/access";
import type { SanctionType } from "@/lib/moderation/warnings";

import { core_users } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import {
  moderationSanctionAppliedEvent,
  moderationSanctionRevokedEvent,
} from "@/events/moderation";
import { isUniqueViolation } from "@/lib/db-errors";
import {
  insertAccountSanction,
  liftAccountSanction,
  SanctionError,
} from "@/lib/moderation/sanctions/write";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { recordWarningAudit } from "@/lib/moderation/warnings/audit";
import { forgetSuspension } from "@/lib/moderation/warnings/suspension";
import {
  accountRestrictedNotification,
  accountSuspendedNotification,
  restrictionLiftedNotification,
  suspensionRevokedNotification,
} from "@/lib/notifications/core-types";

import { reportError } from "./reports";

type Db = Omit<Context["var"]["db"], "$client">;

const assertCanManageSanctions = (moderator: ModeratorContext): void => {
  if (
    !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.manageSanctions)
  ) {
    throw reportError(403, { error: "forbidden" });
  }
};

/** @throws `404` for an unknown member. */
export const loadMember = async (c: Context, userId: number) => {
  const [user] = await c
    .get("db")
    .select({
      id: core_users.id,
      name: core_users.name,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) throw reportError(404, { error: "user_not_found" });

  return user;
};

export interface ApplySanctionInput {
  endsAt: Date | null;
  idempotencyKey: string;
  reason: string;
  type: SanctionType;
  userId: number;
}

const findApplied = async (
  db: Db,
  moderator: ModeratorContext,
  { idempotencyKey, userId }: ApplySanctionInput,
) => {
  const [existing] = await db
    .select({
      id: core_moderation_sanctions.id,
      userId: core_moderation_sanctions.userId,
    })
    .from(core_moderation_sanctions)
    .where(
      and(
        eq(core_moderation_sanctions.createdById, moderator.user.id),
        eq(core_moderation_sanctions.idempotencyKey, idempotencyKey),
      ),
    )
    .limit(1);
  if (existing && existing.userId !== userId) {
    throw reportError(409, { error: "idempotency_conflict" });
  }

  return existing ?? null;
};

/** Tells the member, in the words of the type: only a suspension is one. */
const notifyApplied = async (
  c: Context,
  tx: Db,
  {
    endsAt,
    id,
    type,
    userId,
  }: { endsAt: Date | null; id: number; type: SanctionType; userId: number },
): Promise<void> => {
  const common = {
    actorId: null,
    idempotencyKey: `sanction:${id}`,
    recipients: [userId],
    tx,
  };
  const data = { endsAt: endsAt?.toISOString() ?? null, sanctionId: id };
  const notifications = c.get("notifications");
  if (type === "suspension") {
    await notifications.publish({
      ...common,
      data,
      type: accountSuspendedNotification,
    });

    return;
  }
  await notifications.publish({
    ...common,
    data: { ...data, type },
    type: accountRestrictedNotification,
  });
};

const notifyLifted = async (
  c: Context,
  tx: Db,
  { id, type, userId }: { id: number; type: SanctionType; userId: number },
): Promise<void> => {
  const common = {
    actorId: null,
    idempotencyKey: `sanction-revoked:${id}`,
    recipients: [userId],
    tx,
  };
  const notifications = c.get("notifications");
  if (type === "suspension") {
    await notifications.publish({
      ...common,
      data: { sanctionId: id },
      type: suspensionRevokedNotification,
    });

    return;
  }
  await notifications.publish({
    ...common,
    data: { sanctionId: id, type },
    type: restrictionLiftedNotification,
  });
};

const REFUSED: Record<SanctionError["code"], string> = {
  guest_role: "forbidden",
  invalid_end: "invalid_end",
  not_found: "user_not_found",
  own_role: "forbidden",
  root_role: "forbidden",
  root_user: "protected",
  self: "self",
};

const asReportError = (error: unknown): unknown => {
  if (!(error instanceof SanctionError)) return error;
  const status =
    error.code === "invalid_end" ? 400 : error.code === "not_found" ? 404 : 403;

  return reportError(status, { error: REFUSED[error.code] });
};

/**
 * Applies a sanction to one account by hand. Refuses the moderator themselves,
 * root members and, unless the moderator is root, other staff. The row, the
 * audit entry and the notification commit together; a retry with the same
 * `idempotencyKey` returns the first sanction and does nothing else.
 */
export const applySanction = async (
  c: Context,
  moderator: ModeratorContext,
  input: ApplySanctionInput,
): Promise<{ duplicate: boolean; sanctionId: number; userId: number }> => {
  assertCanManageSanctions(moderator);
  const { userId } = input;
  const user = await loadMember(c, userId);
  const refusal = await warningTargetRefusal(c, moderator, user);
  if (refusal) throw reportError(403, { error: refusal });

  const db = c.get("db");
  const previous = await findApplied(db, moderator, input);
  if (previous) return { duplicate: true, sanctionId: previous.id, userId };

  let row: Awaited<ReturnType<typeof insertAccountSanction>>;
  try {
    row = await db.transaction(async tx => {
      const applied = await insertAccountSanction(tx, {
        actor: { type: "staff", userId: moderator.user.id },
        ...input,
      });
      await recordWarningAudit(c, tx, {
        action: "sanction.applied",
        metadata: {
          endsAt: applied.endsAt?.toISOString() ?? null,
          sanctionId: applied.id,
          source: applied.source,
          type: applied.type,
        },
        user,
      });
      await notifyApplied(c, tx, applied);

      return applied;
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw asReportError(error);
    const existing = await findApplied(db, moderator, input);
    if (!existing) throw error;

    return { duplicate: true, sanctionId: existing.id, userId };
  }

  forgetSuspension(c, userId, { disconnect: row.type === "suspension" });
  await c.get("events").emit(moderationSanctionAppliedEvent, {
    endsAt: row.endsAt?.toISOString() ?? null,
    sanctionId: row.id,
    source: row.source,
    thresholdId: null,
    type: row.type,
    userId,
    warningId: null,
  });

  return { duplicate: false, sanctionId: row.id, userId };
};

/**
 * Lifts one sanction of an account. Its other sanctions, and those of its
 * roles, keep applying. Nobody lifts their own, and only root lifts another
 * staff member's. With `userId`, a sanction of anyone else is `not_found`.
 */
export const revokeSanction = async (
  c: Context,
  moderator: ModeratorContext,
  { id, reason, userId }: { id: number; reason: string; userId?: number },
) => {
  assertCanManageSanctions(moderator);
  const db = c.get("db");
  const [sanction] = await db
    .select()
    .from(core_moderation_sanctions)
    .where(eq(core_moderation_sanctions.id, id))
    .limit(1);
  if (!sanction || (userId !== undefined && sanction.userId !== userId)) {
    throw reportError(404, { error: "not_found" });
  }
  const user = await loadMember(c, sanction.userId);
  const refusal = await warningTargetRefusal(c, moderator, user);
  // A member who became root since is still one another root may free.
  if (refusal === "self" || (refusal && !moderator.set.root)) {
    throw reportError(403, { error: refusal });
  }
  if (sanction.revokedAt) throw reportError(409, { error: "already_revoked" });

  const lifted = await db.transaction(async tx => {
    const row = await liftAccountSanction(tx, {
      id,
      reason,
      revokedById: moderator.user.id,
      userId: user.id,
    });
    if (!row) return false;

    await recordWarningAudit(c, tx, {
      action: "sanction.revoked",
      metadata: { sanctionId: id, type: row.type, warningId: row.warningId },
      user,
    });
    await notifyLifted(c, tx, row);

    return true;
  });
  if (!lifted) throw reportError(409, { error: "already_revoked" });

  forgetSuspension(c, user.id, { disconnect: false });
  await c.get("events").emit(moderationSanctionRevokedEvent, {
    revokedById: moderator.user.id,
    sanctionId: id,
    type: sanction.type,
    userId: user.id,
  });

  return { sanctionId: id, userId: user.id };
};
