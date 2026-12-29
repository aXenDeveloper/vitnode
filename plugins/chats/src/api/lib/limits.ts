import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, asc, count, eq, gt, isNull, sql } from "drizzle-orm";

import type { ViewerProfile } from "@/contract/settings";

import {
  chats_conversations,
  chats_invites,
  chats_starts,
} from "@/database/conversations";
import { roleSettings } from "@/role-settings";

import type { Actor, Db } from "./viewer";

import { loadAiFeatures } from "./ai/gate";
import { refuse } from "./errors";
import { canModerateGlobal } from "./moderators";
import { contextOn } from "./request-context";
import { loadRoleValues } from "./role-values";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Invitations that still count toward their inviter's daily number. */
export const isCountedInvite = () =>
  gt(chats_invites.createdAt, new Date(Date.now() - DAY_MS));

/**
 * Holds what these members may still start or own until the transaction ends,
 * so two writes never take the same last place. Take it after
 * `lockContentAuthorStanding` and before block and conversation locks.
 */
export const holdQuota = async (
  tx: Db,
  ...userIds: number[]
): Promise<void> => {
  for (const id of [...new Set(userIds)].sort((a, b) => a - b)) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`chats:quota:${id}`}))`,
    );
  }
};

/** Conversations started in the last 24 hours, and when each start frees up. */
const loadStarts = async (
  db: Db,
  userId: number,
): Promise<{ createdAt: Date }[]> =>
  await db
    .select({ createdAt: chats_starts.createdAt })
    .from(chats_starts)
    .where(
      and(
        eq(chats_starts.userId, userId),
        gt(chats_starts.createdAt, new Date(Date.now() - DAY_MS)),
      ),
    )
    .orderBy(asc(chats_starts.createdAt));

/** When `max` is no longer reached, given the starts that count, oldest first. */
const nextStartAt = (
  starts: readonly { createdAt: Date }[],
  max: null | number,
): Date | null => {
  if (max === null || starts.length < max) return null;
  const freeing = starts[starts.length - max];

  return max > 0 && freeing
    ? new Date(freeing.createdAt.getTime() + DAY_MS)
    : null;
};

/** Open direct conversations the member started or reopened, and the groups they own. */
const loadUsage = async (
  db: Db,
  userId: number,
): Promise<{ active: number; owned: number }> => {
  const [[direct], [groups]] = await Promise.all([
    db
      .select({ value: count() })
      .from(chats_conversations)
      .where(
        and(
          eq(chats_conversations.initiatorId, userId),
          eq(chats_conversations.kind, "direct"),
          eq(chats_conversations.status, "open"),
          isNull(chats_conversations.deletedAt),
        ),
      ),
    db
      .select({ value: count() })
      .from(chats_conversations)
      .where(
        and(
          eq(chats_conversations.ownerId, userId),
          eq(chats_conversations.kind, "group"),
          isNull(chats_conversations.deletedAt),
        ),
      ),
  ]);
  const owned = groups?.value ?? 0;

  return { active: (direct?.value ?? 0) + owned, owned };
};

/**
 * Whether one more conversation fits the member's active capacity; `false`
 * instead of a refusal, for deciding about somebody else. Hold the quota first.
 */
export const hasActiveCapacity = async (
  c: Context,
  tx: Db,
  actor: Actor,
): Promise<boolean> => {
  const [max, usage] = await Promise.all([
    getRoleSetting(
      contextOn(c, tx),
      roleSettings.conversations.max_active,
      actor,
    ),
    loadUsage(tx, actor.id),
  ]);

  return max === null || usage.active < max;
};

/** Refuses with `active_limit` when the member has no free active conversation. */
export const assertActiveCapacity = async (
  c: Context,
  tx: Db,
  actor: Actor,
): Promise<void> => {
  if (await hasActiveCapacity(c, tx, actor)) return;
  const max = await getRoleSetting(
    contextOn(c, tx),
    roleSettings.conversations.max_active,
    actor,
  );
  refuse("active_limit", { limit: max ?? 0 });
};

/**
 * Whether the member may start one more conversation: their role's grant, the
 * rolling 24 hours, then their active capacity. A message request
 * (`isRequest`) takes its active place only when it is accepted. Call
 * {@link holdQuota} first and {@link recordStart} after.
 */
export const assertCanStart = async (
  c: Context,
  tx: Db,
  actor: Actor,
  { isRequest = false }: { isRequest?: boolean } = {},
): Promise<void> => {
  const scoped = contextOn(c, tx);
  const [canStart, max, starts] = await Promise.all([
    getRoleSetting(scoped, roleSettings.conversations.start, actor),
    getRoleSetting(scoped, roleSettings.conversations.new_per_day, actor),
    loadStarts(tx, actor.id),
  ]);
  if (!canStart) refuse("not_allowed");
  if (max !== null && starts.length >= max) {
    const retryAt = nextStartAt(starts, max);
    refuse("daily_limit", { limit: max, ...(retryAt ? { retryAt } : {}) });
  }
  if (!isRequest) await assertActiveCapacity(c, tx, actor);
};

/** Counts a start against the member's next 24 hours; a request sent again counts again. */
export const recordStart = async (
  tx: Db,
  userId: number,
  conversationId: number,
): Promise<void> => {
  await tx
    .insert(chats_starts)
    .values({ conversationId, createdAt: new Date(), userId });
};

/**
 * Whether the member may own one more group: creating one, or receiving one in
 * a transfer - then `actor` is the new owner. Call {@link holdQuota} for them
 * first. A new group also needs {@link assertCanStart}.
 */
export const assertCanOwnGroup = async (
  c: Context,
  tx: Db,
  actor: Actor,
): Promise<void> => {
  const scoped = contextOn(c, tx);
  const [canCreate, max, usage] = await Promise.all([
    getRoleSetting(scoped, roleSettings.groups.create, actor),
    getRoleSetting(scoped, roleSettings.groups.max_owned, actor),
    loadUsage(tx, actor.id),
  ]);
  if (!canCreate) refuse("not_allowed");
  if (max !== null && usage.owned >= max) {
    refuse("owned_groups_limit", { limit: max });
  }
  await assertActiveCapacity(c, tx, actor);
};

/**
 * How many accepted members each owner's groups may have, decided by all of the
 * owner's roles. One read however many owners. An unknown owner is missing.
 */
export const loadGroupSizeLimits = async (
  c: Context,
  db: Db,
  ownerIds: readonly (null | number)[],
): Promise<Map<number, null | number>> =>
  await loadRoleValues(c, db, roleSettings.groups.max_members, ownerIds);

/** What the member may do and how much of it is used, for their profile. */
export const readLimits = async (
  c: Context,
  db: Db,
  actor: Actor,
): Promise<ViewerProfile["limits"]> => {
  const [
    canUse,
    canStart,
    newPerDay,
    maxActive,
    canCreateGroups,
    maxOwnedGroups,
    maxGroupMembers,
    maxLength,
    canSchedule,
    canUpload,
    maxFileMb,
    canReadGlobal,
    canPostGlobal,
    moderatesGlobal,
    canPinGlobal,
    canSilenceGlobal,
    starts,
    usage,
    ai,
  ] = await Promise.all([
    getRoleSetting(c, roleSettings.access.use, actor),
    getRoleSetting(c, roleSettings.conversations.start, actor),
    getRoleSetting(c, roleSettings.conversations.new_per_day, actor),
    getRoleSetting(c, roleSettings.conversations.max_active, actor),
    getRoleSetting(c, roleSettings.groups.create, actor),
    getRoleSetting(c, roleSettings.groups.max_owned, actor),
    getRoleSetting(c, roleSettings.groups.max_members, actor),
    getRoleSetting(c, roleSettings.messages.max_length, actor),
    getRoleSetting(c, roleSettings.messages.schedule, actor),
    getRoleSetting(c, roleSettings.files.upload, actor),
    getRoleSetting(c, roleSettings.files.max_size, actor),
    getRoleSetting(c, roleSettings.global.read, actor),
    getRoleSetting(c, roleSettings.global.post, actor),
    canModerateGlobal(c, actor, "can_remove"),
    canModerateGlobal(c, actor, "can_pin"),
    canModerateGlobal(c, actor, "can_silence"),
    loadStarts(db, actor.id),
    loadUsage(db, actor.id),
    loadAiFeatures(c, actor.id),
  ]);

  return {
    active: usage.active,
    canCreateGroups,
    canModerateGlobal: moderatesGlobal,
    canPinGlobal,
    canPostGlobal,
    canReadGlobal,
    canSchedule,
    canSilenceGlobal,
    canStart,
    canSummarize: ai.summarize.status === "ready",
    canTranslate: ai.translate.status === "ready",
    canUpload: canUpload && c.get("storage").supportsPrivateFiles(),
    canUse,
    maxActive,
    maxFileMb: maxFileMb ?? 0,
    maxGroupMembers: maxGroupMembers ?? 0,
    maxLength: maxLength ?? 0,
    maxOwnedGroups,
    newPerDay,
    nextStartAt: nextStartAt(starts, newPerDay)?.toISOString() ?? null,
    ownedGroups: usage.owned,
    startedToday: starts.length,
  };
};
