import type { SQL } from "drizzle-orm";

import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";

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

/**
 * Counts on both sides of a follow; `step` is `1` or `-1`. Never below zero.
 * Returns how many members the follower follows now. Call it once, in the
 * transaction that started or stopped the follow. Server-only.
 */
export const shiftMemberFollowCounters = async (
  tx: ContentDatabase,
  { followerId, followingId }: MemberFollowKey,
  step: -1 | 1,
): Promise<number> => {
  const shift = (column: typeof core_users.followersCount): SQL =>
    sql`GREATEST(${column} + ${step}, 0)`;

  const shiftFollowed = async () => {
    await tx
      .update(core_users)
      .set({ followersCount: shift(core_users.followersCount) })
      .where(eq(core_users.id, followingId));
  };

  // Lowest id first, like `recountMemberFollows`: two members who follow each
  // other at once would otherwise each wait for the row the other one holds.
  const followedFirst = followingId < followerId;
  if (followedFirst) await shiftFollowed();
  const [follower] = await tx
    .update(core_users)
    .set({ followingCount: shift(core_users.followingCount) })
    .where(eq(core_users.id, followerId))
    .returning({ following: core_users.followingCount });
  if (!followedFirst) await shiftFollowed();

  return follower?.following ?? 0;
};

/** The follower already follows as many members as their roles allow. */
export class MemberFollowLimitError extends Error {
  constructor() {
    super("The member follow limit is reached.");
    this.name = "MemberFollowLimitError";
  }
}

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
 * The caller checks that the follow is allowed, except for `maxFollowing`: only
 * the locked counter can hold parallel follows to it. Server-only.
 *
 * @throws {MemberFollowLimitError} When a new follow goes over `maxFollowing`.
 */
export const followMember = async (
  db: ContentDatabase,
  key: MemberFollowKey,
  {
    anonymous,
    defaultAnonymous = false,
    delivery,
    maxFollowing = null,
  }: {
    anonymous?: boolean;
    defaultAnonymous?: boolean;
    delivery?: FollowDelivery;
    /** The most members the follower may follow; `null` for no limit. */
    maxFollowing?: null | number;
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
      const following = await shiftMemberFollowCounters(tx, key, 1);
      if (maxFollowing !== null && following > maxFollowing) {
        throw new MemberFollowLimitError();
      }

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
    await shiftMemberFollowCounters(tx, key, -1);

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

/**
 * Sets both counters of `userIds` to what the follows say, for a repair: every
 * follow, unfollow and import already keeps them right. Returns how many
 * members were wrong, so a second call answers `0`. Pass a few hundred ids at a
 * time and the transaction, not the database: the members stay locked while
 * their follows are counted. Server-only.
 */
export const recountMemberFollows = async (
  tx: ContentDatabase,
  userIds: readonly number[],
): Promise<number> => {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return 0;

  // Locked before counting. A follow in progress stored its row first: it is
  // either committed and counted, or still waits to add itself afterwards.
  const members = await tx
    .select({
      followersCount: core_users.followersCount,
      followingCount: core_users.followingCount,
      id: core_users.id,
    })
    .from(core_users)
    .where(inArray(core_users.id, ids))
    .orderBy(asc(core_users.id))
    .for("no key update");
  const countBy = async (member: typeof t.followerId) => {
    const rows = await tx
      .select({ id: member, total: count() })
      .from(t)
      .where(and(inArray(member, ids), isNull(t.unfollowedAt)))
      .groupBy(member);

    return new Map(rows.map(row => [row.id, row.total]));
  };
  // One connection under the members' locks: these run in order.
  const followers = await countBy(t.followingId);
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const following = await countBy(t.followerId);

  let corrected = 0;
  for (const member of members) {
    const followersCount = followers.get(member.id) ?? 0;
    const followingCount = following.get(member.id) ?? 0;
    if (
      member.followersCount === followersCount &&
      member.followingCount === followingCount
    ) {
      continue;
    }
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await tx
      .update(core_users)
      .set({ followersCount, followingCount })
      .where(eq(core_users.id, member.id));
    corrected += 1;
  }

  return corrected;
};
