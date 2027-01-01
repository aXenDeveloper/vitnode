import type { Context } from "hono";

import { and, count, eq, gt, isNull, or } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_files } from "@/database/files";
import { core_payments } from "@/database/payments";
import { core_reactions_entries } from "@/database/reactions";
import { core_users, core_users_sso } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { findOpenAccountDeletion } from "@/lib/account-deletion/requests";
import { isAccountHeld } from "@/lib/account-holds/auth-state";
import { isStaff } from "@/lib/check-staff-permission";

export const validMergePair = (
  adminId: number,
  sourceId: number,
  targetId: number,
) => sourceId !== targetId && adminId !== sourceId && adminId !== targetId;

export const inspectMergeMember = async (
  c: Context<EnvVitNode>,
  id: number,
) => {
  const db = c.get("db");
  const [user] = await db
    .select({
      id: core_users.id,
      name: core_users.name,
      verified: core_users.emailVerified,
      followers: core_users.followersCount,
      following: core_users.followingCount,
    })
    .from(core_users)
    .where(eq(core_users.id, id));
  if (!user) return null;

  const [files, reactions, sso, payments, sanctions] = await Promise.all([
    db.select({ n: count() }).from(core_files).where(eq(core_files.userId, id)),
    db
      .select({ n: count() })
      .from(core_reactions_entries)
      .where(eq(core_reactions_entries.userId, id)),
    db
      .select({ n: count() })
      .from(core_users_sso)
      .where(eq(core_users_sso.userId, id)),
    db
      .select({ id: core_payments.id })
      .from(core_payments)
      .where(eq(core_payments.userId, id))
      .limit(1),
    db
      .select({ id: core_moderation_sanctions.id })
      .from(core_moderation_sanctions)
      .where(
        and(
          eq(core_moderation_sanctions.userId, id),
          isNull(core_moderation_sanctions.revokedAt),
          or(
            isNull(core_moderation_sanctions.endsAt),
            gt(core_moderation_sanctions.endsAt, new Date()),
          ),
        ),
      )
      .limit(1),
  ]);
  const [admin, moderator, held, deletion] = await Promise.all([
    isStaff(c, { type: "admin", userId: id }),
    isStaff(c, { type: "moderator", userId: id }),
    isAccountHeld(db, id),
    findOpenAccountDeletion(c, id),
  ]);

  return {
    ...user,
    files: files[0]?.n ?? 0,
    reactions: reactions[0]?.n ?? 0,
    connections: sso[0]?.n ?? 0,
    staff: admin || moderator,
    held,
    pendingDeletion: Boolean(deletion),
    payments: payments.length > 0,
    sanctions: sanctions.length > 0,
  };
};
