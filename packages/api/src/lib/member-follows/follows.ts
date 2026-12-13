import type { SQL } from "drizzle-orm";

import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";
import type { FollowDelivery } from "@/lib/notifications/follow";

import {
  decodeFollowerCursor,
  encodeFollowerCursor,
} from "@/content/server/follows";
import { core_user_follows } from "@/database/user-follows";
import { core_users } from "@/database/users";
import { getFollowPreferences } from "@/models/notifications/follow-preferences";

/** One member's follow of another. */
export interface MemberFollowKey {
  followerId: number;
  followingId: number;
}

/** A member follow as the follower sees it. */
export interface MemberFollowState {
  /** Hidden from public lists. `false` while not following. */
  anonymous: boolean;
  delivery: FollowDelivery | null;
  following: boolean;
}

const NOT_FOLLOWING: MemberFollowState = {
  anonymous: false,
  delivery: null,
  following: false,
};

const t = core_user_follows;

const whereKey = ({ followerId, followingId }: MemberFollowKey) =>
  and(eq(t.followerId, followerId), eq(t.followingId, followingId));

const returned = {
  anonymous: t.anonymous,
  email: t.email,
  inApp: t.inApp,
  unfollowedAt: t.unfollowedAt,
};

const stateOf = (
  row:
    | undefined
    | {
        anonymous: boolean;
        email: FollowDelivery["email"];
        inApp: boolean;
        unfollowedAt: Date | null;
      },
): MemberFollowState =>
  row && row.unfollowedAt === null
    ? {
        anonymous: row.anonymous,
        delivery: { email: row.email, inApp: row.inApp },
        following: true,
      }
    : NOT_FOLLOWING;

/** The follower's follow of one member; an unfollow reads as not following. Server-only. */
export const readMemberFollow = async (
  db: ContentDatabase,
  key: MemberFollowKey,
): Promise<MemberFollowState> => {
  const [row] = await db.select(returned).from(t).where(whereKey(key)).limit(1);

  return stateOf(row);
};

/** Counts on both sides of a follow; `step` is `1` or `-1`. Never below zero. */
const shiftCounters = async (
  tx: ContentDatabase,
  { followerId, followingId }: MemberFollowKey,
  step: -1 | 1,
) => {
  const shift = (column: typeof core_users.followersCount): SQL =>
    sql`GREATEST(${column} + ${step}, 0)`;

  await tx
    .update(core_users)
    .set({ followersCount: shift(core_users.followersCount) })
    .where(eq(core_users.id, followingId));
  await tx
    .update(core_users)
    .set({ followingCount: shift(core_users.followingCount) })
    .where(eq(core_users.id, followerId));
};

/** What {@link followMember} did. */
export interface MemberFollowResult {
  /** `true` when a new follow period started: a first follow or a refollow. */
  started: boolean;
  state: MemberFollowState;
}

/**
 * Follows a member, in one transaction with both members' counters. Without
 * `delivery`, a new or restarted follow takes the follower's account follow
 * defaults and an active one keeps what it has; with `delivery`, that choice
 * is saved. `anonymous` works the same way, falling back to
 * `defaultAnonymous`. Concurrent follows of the same pair count once: the
 * insert and the restart each change a row only when it was not active.
 * The caller checks that the follow is allowed. Server-only.
 */
export const followMember = async (
  db: ContentDatabase,
  key: MemberFollowKey,
  {
    anonymous,
    defaultAnonymous = false,
    delivery,
  }: {
    anonymous?: boolean;
    defaultAnonymous?: boolean;
    delivery?: FollowDelivery;
  } = {},
): Promise<MemberFollowResult> =>
  await db.transaction(async tx => {
    const values =
      delivery ??
      (await getFollowPreferences(tx, key.followerId)).defaultDelivery;
    const now = new Date();
    const fresh = {
      anonymous: anonymous ?? defaultAnonymous,
      email: values.email,
      followedAt: now,
      inApp: values.inApp,
      unfollowedAt: null,
      updatedAt: now,
    };

    const [inserted] = await tx
      .insert(t)
      .values({ ...fresh, ...key })
      .onConflictDoNothing({ target: [t.followerId, t.followingId] })
      .returning(returned);
    const [restarted] = inserted
      ? []
      : await tx
          .update(t)
          .set(fresh)
          .where(and(whereKey(key), sql`${t.unfollowedAt} IS NOT NULL`))
          .returning(returned);

    const started = inserted ?? restarted;
    if (started) {
      await shiftCounters(tx, key, 1);

      return { started: true, state: stateOf(started) };
    }

    // Already active: save only what was given.
    const patch = {
      ...(anonymous === undefined ? {} : { anonymous }),
      ...(delivery ? { email: delivery.email, inApp: delivery.inApp } : {}),
    };
    const [row] =
      Object.keys(patch).length > 0
        ? await tx
            .update(t)
            .set({ ...patch, updatedAt: now })
            .where(whereKey(key))
            .returning(returned)
        : await tx.select(returned).from(t).where(whereKey(key)).limit(1);

    return { started: false, state: stateOf(row) };
  });

/**
 * Stops a follow and keeps the row, with both counters, in one transaction.
 * Idempotent: `false` when there was no active follow. Server-only.
 */
export const unfollowMember = async (
  db: ContentDatabase,
  key: MemberFollowKey,
): Promise<boolean> =>
  await db.transaction(async tx => {
    const now = new Date();
    const changed = await tx
      .update(t)
      .set({ unfollowedAt: now, updatedAt: now })
      .where(and(whereKey(key), isNull(t.unfollowedAt)))
      .returning({ followerId: t.followerId });
    if (changed.length === 0) return false;
    await shiftCounters(tx, key, -1);

    return true;
  });

/** Page size of the follower and following lists. */
export const MEMBER_FOLLOWS_PAGE_SIZE = 30;

/** One row of a follower or following list. */
export interface MemberFollowListRow {
  /** Set only on rows the viewer may see as anonymous. */
  anonymous: boolean;
  followedAt: Date;
  /** The listed member: the follower, or the member followed. */
  userId: number;
}

/** One page of a follower or following list. */
export interface MemberFollowListPage {
  /** Anonymous rows left out of `rows`. */
  anonymousCount: number;
  nextCursor: null | string;
  rows: MemberFollowListRow[];
}

/**
 * Who follows a member (`direction: "followers"`) or whom they follow
 * (`"following"`), newest first. Anonymous follows are counted, not listed,
 * except to the member who made them. `cursor` is the previous page's
 * `nextCursor`. Server-only.
 */
export const listMemberFollows = async (
  db: ContentDatabase,
  {
    cursor,
    direction,
    userId,
    viewerId,
  }: {
    cursor?: string;
    direction: "followers" | "following";
    /** The member whose list it is. */
    userId: number;
    viewerId: null | number;
  },
): Promise<MemberFollowListPage> => {
  const owner = direction === "followers" ? t.followingId : t.followerId;
  const listed = direction === "followers" ? t.followerId : t.followingId;
  const after = cursor ? decodeFollowerCursor(cursor) : null;
  // An anonymous follow is visible to the member who made it.
  const visible =
    viewerId === null
      ? eq(t.anonymous, false)
      : or(eq(t.anonymous, false), eq(t.followerId, viewerId));
  const base = and(eq(owner, userId), isNull(t.unfollowedAt));

  const [rows, [hidden]] = await Promise.all([
    db
      .select({
        anonymous: t.anonymous,
        followedAt: t.followedAt,
        followedAtText: sql<string>`${t.followedAt}::text`,
        userId: listed,
      })
      .from(t)
      .where(
        and(
          base,
          visible,
          after
            ? sql`(${t.followedAt}, ${listed}) < (${after.followedAt}::timestamp, ${after.userId})`
            : undefined,
        ),
      )
      .orderBy(desc(t.followedAt), desc(listed))
      .limit(MEMBER_FOLLOWS_PAGE_SIZE + 1),
    db
      .select({ total: count() })
      .from(t)
      .where(
        and(
          base,
          eq(t.anonymous, true),
          viewerId === null ? undefined : sql`${t.followerId} <> ${viewerId}`,
        ),
      ),
  ]);

  const page = rows.slice(0, MEMBER_FOLLOWS_PAGE_SIZE);
  const last = page.at(-1);

  return {
    anonymousCount: hidden?.total ?? 0,
    nextCursor:
      rows.length > MEMBER_FOLLOWS_PAGE_SIZE && last
        ? encodeFollowerCursor(last.followedAtText, last.userId)
        : null,
    rows: page.map(row => ({
      anonymous: row.anonymous,
      followedAt: row.followedAt,
      userId: row.userId,
    })),
  };
};

/** One of a member's own follows, with its delivery. */
export interface OwnMemberFollowRow {
  anonymous: boolean;
  delivery: FollowDelivery;
  followedAt: Date;
  followingId: number;
}

/**
 * The members a member follows, with each follow's delivery, newest first -
 * for their notification settings. Server-only.
 */
export const listOwnMemberFollows = async (
  db: ContentDatabase,
  { cursor, userId }: { cursor?: string; userId: number },
): Promise<{ nextCursor: null | string; rows: OwnMemberFollowRow[] }> => {
  const after = cursor ? decodeFollowerCursor(cursor) : null;
  const rows = await db
    .select({
      anonymous: t.anonymous,
      email: t.email,
      followedAt: t.followedAt,
      followedAtText: sql<string>`${t.followedAt}::text`,
      followingId: t.followingId,
      inApp: t.inApp,
    })
    .from(t)
    .where(
      and(
        eq(t.followerId, userId),
        isNull(t.unfollowedAt),
        after
          ? sql`(${t.followedAt}, ${t.followingId}) < (${after.followedAt}::timestamp, ${after.userId})`
          : undefined,
      ),
    )
    .orderBy(desc(t.followedAt), desc(t.followingId))
    .limit(MEMBER_FOLLOWS_PAGE_SIZE + 1);

  const page = rows.slice(0, MEMBER_FOLLOWS_PAGE_SIZE);
  const last = page.at(-1);

  return {
    nextCursor:
      rows.length > MEMBER_FOLLOWS_PAGE_SIZE && last
        ? encodeFollowerCursor(last.followedAtText, last.followingId)
        : null,
    rows: page.map(row => ({
      anonymous: row.anonymous,
      delivery: { email: row.email, inApp: row.inApp },
      followedAt: row.followedAt,
      followingId: row.followingId,
    })),
  };
};

/**
 * Lowers the counters of everyone an erased account followed or was followed
 * by, inside the erasing transaction; the rows themselves go with the
 * `core_users` cascade. Server-only.
 */
export const releaseMemberFollowCounters = async (
  tx: ContentDatabase,
  userId: number,
): Promise<void> => {
  await tx.execute(sql`
    UPDATE ${core_users} AS u
    SET "followersCount" = GREATEST(u."followersCount" - 1, 0)
    FROM ${t} AS f
    WHERE f."followerId" = ${userId}
      AND f."followingId" = u."id"
      AND f."unfollowedAt" IS NULL
  `);
  await tx.execute(sql`
    UPDATE ${core_users} AS u
    SET "followingCount" = GREATEST(u."followingCount" - 1, 0)
    FROM ${t} AS f
    WHERE f."followingId" = ${userId}
      AND f."followerId" = u."id"
      AND f."unfollowedAt" IS NULL
  `);
};
