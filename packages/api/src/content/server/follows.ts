import type { Context } from "hono";

import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";

import type { FollowDelivery } from "../../lib/notifications/follow";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_follows } from "../../database/content-follows";
import { core_users } from "../../database/users";
import { isPresenceHidden } from "../../lib/user-presence";
import { getFollowPreferences } from "../../models/notifications/follow-preferences";
import { resolveBrowseAnonymouslyPolicies } from "../../models/user-presence";
import { contentIdKey } from "../ids";
import { TIMESTAMP_TEXT } from "./thread";

/** One member's follow of one record. */
export interface ContentFollowKey {
  contentTypeId: string;
  itemId: ContentId;
  userId: number;
}

/** A follow's state as the viewer sees it. */
export interface ContentFollowState {
  /** Hidden from the public followers list. `false` while not following. */
  anonymous: boolean;
  delivery: FollowDelivery | null;
  following: boolean;
}

const NOT_FOLLOWING: ContentFollowState = {
  anonymous: false,
  delivery: null,
  following: false,
};

const whereKey = ({ contentTypeId, itemId, userId }: ContentFollowKey) =>
  and(
    eq(core_content_follows.userId, userId),
    eq(core_content_follows.contentTypeId, contentTypeId),
    eq(core_content_follows.itemId, contentIdKey(itemId)),
  );

const stateOf = (
  row:
    | undefined
    | {
        anonymous: boolean;
        email: FollowDelivery["email"];
        inApp: boolean;
        unfollowedAt: Date | null;
      },
): ContentFollowState =>
  row && row.unfollowedAt === null
    ? {
        anonymous: row.anonymous,
        delivery: { email: row.email, inApp: row.inApp },
        following: true,
      }
    : NOT_FOLLOWING;

const returned = {
  anonymous: core_content_follows.anonymous,
  email: core_content_follows.email,
  inApp: core_content_follows.inApp,
  unfollowedAt: core_content_follows.unfollowedAt,
};

/** The viewer's follow of one record; an opt-out reads as not following. Server-only. */
export const readContentFollow = async (
  db: ContentDatabase,
  key: ContentFollowKey,
): Promise<ContentFollowState> => {
  const [row] = await db
    .select(returned)
    .from(core_content_follows)
    .where(whereKey(key))
    .limit(1);

  return stateOf(row);
};

/**
 * Whether a member's new follows start anonymous: exactly when they browse
 * anonymously - their own choice after their roles' Browse anonymously policy,
 * the rule presence uses. `false` for an unknown member. Server-only.
 */
export const followsAnonymouslyByDefault = async (
  c: Context,
  userId: number,
): Promise<boolean> => {
  const [user] = await c
    .get("db")
    .select({
      hideOnlineStatus: core_users.hideOnlineStatus,
      id: core_users.id,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) return false;
  const policy = (await resolveBrowseAnonymouslyPolicies(c, [user])).get(
    user.id,
  );

  return isPresenceHidden(policy ?? "allowed", user.hideOnlineStatus);
};

/**
 * A manual Follow. Without `delivery`, a new or restarted follow takes the
 * member's account defaults and an active one keeps what it has; with
 * `delivery`, that choice is saved. `anonymous` works the same way: saved
 * when given, otherwise a new or restarted follow takes `defaultAnonymous`
 * (see {@link followsAnonymouslyByDefault}) and an active one keeps its
 * setting. Restarting an opted-out follow starts a new follow period;
 * changing an active one keeps its start. One statement, so concurrent writes
 * to the same key serialize on its primary key. Server-only.
 */
export const followContent = async (
  db: ContentDatabase,
  key: ContentFollowKey,
  {
    anonymous,
    defaultAnonymous = false,
    delivery,
  }: {
    anonymous?: boolean;
    defaultAnonymous?: boolean;
    delivery?: FollowDelivery;
  } = {},
): Promise<ContentFollowState> => {
  const values =
    delivery ?? (await getFollowPreferences(db, key.userId)).defaultDelivery;
  const now = new Date();
  const t = core_content_follows;
  const active = sql`${t.unfollowedAt} IS NULL`;

  const [row] = await db
    .insert(t)
    .values({
      anonymous: anonymous ?? defaultAnonymous,
      contentTypeId: key.contentTypeId,
      email: values.email,
      followedAt: now,
      inApp: values.inApp,
      itemId: contentIdKey(key.itemId),
      unfollowedAt: null,
      updatedAt: now,
      userId: key.userId,
    })
    .onConflictDoUpdate({
      set: {
        anonymous:
          anonymous ??
          sql`CASE WHEN ${active} THEN ${t.anonymous} ELSE excluded."anonymous" END`,
        email: delivery
          ? sql`excluded."email"`
          : sql`CASE WHEN ${active} THEN ${t.email} ELSE excluded."email" END`,
        followedAt: sql`CASE WHEN ${active} THEN ${t.followedAt} ELSE excluded."followedAt" END`,
        inApp: delivery
          ? sql`excluded."inApp"`
          : sql`CASE WHEN ${active} THEN ${t.inApp} ELSE excluded."inApp" END`,
        unfollowedAt: null,
        updatedAt: now,
      },
      target: [t.userId, t.contentTypeId, t.itemId],
    })
    .returning(returned);

  return stateOf(row);
};

/**
 * Follows a thread root because the member replied in it - only when they
 * never decided about this root: an active follow keeps its delivery and an
 * opt-out stays an opt-out. The caller checks the account's auto-follow
 * setting. Call it in the transaction that stores the reply, so a rollback
 * leaves neither. Server-only.
 */
export const autoFollowContent = async (
  tx: ContentDatabase,
  key: ContentFollowKey,
  {
    anonymous = false,
    delivery,
  }: { anonymous?: boolean; delivery: FollowDelivery },
): Promise<boolean> => {
  const now = new Date();
  const inserted = await tx
    .insert(core_content_follows)
    .values({
      anonymous,
      contentTypeId: key.contentTypeId,
      email: delivery.email,
      followedAt: now,
      inApp: delivery.inApp,
      itemId: contentIdKey(key.itemId),
      updatedAt: now,
      userId: key.userId,
    })
    .onConflictDoNothing()
    .returning({ userId: core_content_follows.userId });

  return inserted.length > 0;
};

const whereRecord = ({
  contentTypeId,
  itemId,
}: Pick<ContentFollowKey, "contentTypeId" | "itemId">) =>
  and(
    eq(core_content_follows.contentTypeId, contentTypeId),
    eq(core_content_follows.itemId, contentIdKey(itemId)),
    isNull(core_content_follows.unfollowedAt),
  );

/** Active followers of one record, anonymous ones included. Server-only. */
export const countContentFollowers = async (
  db: ContentDatabase,
  record: Pick<ContentFollowKey, "contentTypeId" | "itemId">,
): Promise<number> => {
  const [row] = await db
    .select({ total: count() })
    .from(core_content_follows)
    .where(whereRecord(record));

  return row?.total ?? 0;
};

/** Page size of {@link listContentFollowers}. */
export const CONTENT_FOLLOWERS_LIST_PAGE_SIZE = 30;

/** One row of a record's followers list. */
export interface ContentFollowerRow {
  /** Only ever `true` on the viewer's own row. */
  anonymous: boolean;
  followedAt: Date;
  userId: number;
}

/**
 * A record's active followers, newest first: everyone public plus the
 * viewer's own follow even when it is anonymous. `cursor` is the previous
 * page's `nextCursor`. `anonymousCount` counts the other anonymous followers.
 * Server-only.
 */
export const listContentFollowers = async (
  db: ContentDatabase,
  key: ContentFollowKey,
  { cursor }: { cursor?: string } = {},
): Promise<{
  anonymousCount: number;
  nextCursor: null | string;
  rows: ContentFollowerRow[];
}> => {
  const t = core_content_follows;
  const after = cursor ? decodeFollowerCursor(cursor) : null;
  // The timestamp as Postgres prints it, so the cursor keeps microseconds.
  const followedAtText = sql<string>`${t.followedAt}::text`;

  const [rows, [anonymous]] = await Promise.all([
    db
      .select({
        anonymous: t.anonymous,
        followedAt: t.followedAt,
        followedAtText,
        userId: t.userId,
      })
      .from(t)
      .where(
        and(
          whereRecord(key),
          or(eq(t.anonymous, false), eq(t.userId, key.userId)),
          after
            ? sql`(${t.followedAt}, ${t.userId}) < (${after.followedAt}::timestamp, ${after.userId})`
            : undefined,
        ),
      )
      .orderBy(desc(t.followedAt), desc(t.userId))
      .limit(CONTENT_FOLLOWERS_LIST_PAGE_SIZE + 1),
    db
      .select({ total: count() })
      .from(t)
      .where(
        and(
          whereRecord(key),
          eq(t.anonymous, true),
          sql`${t.userId} <> ${key.userId}`,
        ),
      ),
  ]);

  const page = rows.slice(0, CONTENT_FOLLOWERS_LIST_PAGE_SIZE);
  const last = page.at(-1);

  return {
    anonymousCount: anonymous?.total ?? 0,
    nextCursor:
      rows.length > CONTENT_FOLLOWERS_LIST_PAGE_SIZE && last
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
 * The opaque cursor of a followers page: the last row's `followedAt` as
 * Postgres prints it (microseconds kept) and its user id. Server-only.
 */
export const encodeFollowerCursor = (followedAt: string, userId: number) =>
  Buffer.from(JSON.stringify([followedAt, userId])).toString("base64url");

/** Reads {@link encodeFollowerCursor}; `null` for a cursor this server never issued. Server-only. */
export const decodeFollowerCursor = (
  cursor: string,
): null | { followedAt: string; userId: number } => {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString(),
    );
    if (
      Array.isArray(value) &&
      typeof value[0] === "string" &&
      TIMESTAMP_TEXT.test(value[0]) &&
      Number.isSafeInteger(value[1])
    ) {
      return { followedAt: value[0], userId: value[1] as number };
    }
  } catch {
    // Fall through: a malformed cursor reads as the first page.
  }

  return null;
};

/**
 * Stops follow-based delivery and remembers the opt-out, so a later reply
 * does not follow again. Idempotent, and writes nothing without an active
 * follow. `true` when a follow stopped. Server-only.
 */
export const unfollowContent = async (
  db: ContentDatabase,
  key: ContentFollowKey,
): Promise<boolean> => {
  const now = new Date();
  const changed = await db
    .update(core_content_follows)
    .set({ unfollowedAt: now, updatedAt: now })
    .where(and(whereKey(key), isNull(core_content_follows.unfollowedAt)))
    .returning({ userId: core_content_follows.userId });

  return changed.length > 0;
};

/**
 * Removes every follow of a deleted record, inside the deleting transaction.
 * A no-op for a type without `follow`. Server-only.
 */
export const deleteContentFollows = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
): Promise<void> => {
  if (!definition.follow.enabled) return;

  await tx
    .delete(core_content_follows)
    .where(
      and(
        eq(core_content_follows.contentTypeId, definition.id),
        eq(core_content_follows.itemId, contentIdKey(itemId)),
      ),
    );
};
