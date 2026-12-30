import type { AuditArea } from "@vitnode/api/lib/audit/const";
import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { isStaffMember } from "@vitnode/api/lib/user-blocks/server";
import { and, eq, gt, isNull } from "drizzle-orm";

import type { Restriction, SilenceInput } from "@/contract/admin";

import {
  chats_conversations,
  chats_restrictions,
} from "@/database/conversations";
import { manifest } from "@/manifest.gen";

import { refuse } from "./errors";
import { publishAccount, publishConversation } from "./publish";

export type RestrictionRow = typeof chats_restrictions.$inferSelect;

export const toRestriction = (row: RestrictionRow): Restriction => ({
  actorId: row.actorId,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  id: row.id,
  isActive: row.revokedAt === null && row.expiresAt > new Date(),
  reason: row.reason,
  revokedAt: row.revokedAt?.toISOString() ?? null,
  userId: row.userId,
});

const isInForce = (userId: number) =>
  and(
    eq(chats_restrictions.userId, userId),
    isNull(chats_restrictions.revokedAt),
    gt(chats_restrictions.expiresAt, new Date()),
  );

/** The silenced member's own browsers: their composer and limits changed. */
const tellMember = async (c: Context, userId: number): Promise<void> => {
  const [global] = await c
    .get("db")
    .select({ id: chats_conversations.id })
    .from(chats_conversations)
    .where(eq(chats_conversations.kind, "global"))
    .limit(1);
  publishAccount(c, [userId]);
  if (global) publishConversation(c, [userId], global.id);
};

/**
 * Silences a member in the global chat until it runs out, in place of any
 * silence they already have. Staff cannot be silenced. Logged with who, why
 * and until when; the caller has checked the permission.
 */
export const silenceMember = async (
  c: Context,
  { actorId, area }: { actorId: number; area: AuditArea },
  { minutes, reason, userId }: SilenceInput,
): Promise<RestrictionRow> => {
  const [target] = await c
    .get("db")
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!target) return refuse("not_found");
  if (userId === actorId || (await isStaffMember(c, userId))) {
    return refuse("not_allowed");
  }

  const row = await c.get("db").transaction(async tx => {
    await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .for("no key update");
    await tx
      .update(chats_restrictions)
      .set({ revokedAt: new Date() })
      .where(isInForce(userId));
    const [created] = await tx
      .insert(chats_restrictions)
      .values({
        actorId,
        expiresAt: new Date(Date.now() + minutes * 60_000),
        reason,
        userId,
      })
      .returning();
    await c.get("audit").record(
      {
        action: "member.silenced",
        area,
        metadata: { expiresAt: created.expiresAt.toISOString(), reason },
        pluginId: manifest.id,
        target: { id: userId, type: "user" },
      },
      { tx },
    );

    return created;
  });
  await tellMember(c, userId);

  return row;
};

/** Ends a member's silence early. 404 when they have none. */
export const unsilenceMember = async (
  c: Context,
  area: AuditArea,
  userId: number,
): Promise<void> => {
  await c.get("db").transaction(async tx => {
    const ended = await tx
      .update(chats_restrictions)
      .set({ revokedAt: new Date() })
      .where(isInForce(userId))
      .returning({ id: chats_restrictions.id });
    if (ended.length === 0) return refuse("not_found");
    await c.get("audit").record(
      {
        action: "member.unsilenced",
        area,
        pluginId: manifest.id,
        target: { id: userId, type: "user" },
      },
      { tx },
    );
  });
  await tellMember(c, userId);
};
