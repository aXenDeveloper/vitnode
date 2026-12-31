import type { SQL } from "drizzle-orm";

import { and, eq, inArray, isNull, lte, or } from "drizzle-orm";

import type {
  NotificationFollowContext,
  NotificationFollowRow,
} from "@/lib/notifications/preferences";
import type { RegisteredNotificationType } from "@/lib/notifications/registry";

import { core_content_follows } from "@/database/content-follows";
import { core_user_follows } from "@/database/user-follows";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@/lib/member-follows/limits";

import type { NotificationEventRow } from "./render";
import type { NotificationsDb } from "./shared";

/**
 * The follow context of a stored event, or `null` when its type has none or
 * its hook throws, which `onError` hears about.
 */
export const notificationFollowContextOf = (
  registered: RegisteredNotificationType,
  event: Pick<NotificationEventRow, "subjectId" | "subjectType">,
  data: unknown,
  onError?: (error: unknown) => void,
): NotificationFollowContext | null => {
  const hook = registered.definition.follow;
  if (!hook) return null;
  try {
    return hook({
      data,
      subject:
        event.subjectType && event.subjectId
          ? { id: event.subjectId, type: event.subjectType }
          : null,
    });
  } catch (error) {
    onError?.(error);

    return null;
  }
};

/**
 * The condition that a follow counts for activity at `since`: it had started,
 * and for an imported follow the import was done. Every query that picks
 * followers as recipients uses it. Whether the follow is still active is up to
 * the caller. Server-only.
 */
export const followDelivers = (
  follows: typeof core_content_follows | typeof core_user_follows,
  since: Date,
): SQL | undefined =>
  and(
    lte(follows.followedAt, since),
    or(isNull(follows.deliverFrom), lte(follows.deliverFrom, since)),
  );

/** A row for the channel decision, whose `followedAt` is when delivery starts. */
const deliveringRow = ({
  deliverFrom,
  email,
  followedAt,
  inApp,
}: NotificationFollowRow & {
  deliverFrom: Date | null;
}): NotificationFollowRow => ({
  email,
  followedAt:
    deliverFrom && deliverFrom > followedAt ? deliverFrom : followedAt,
  inApp,
});

const followKey = (userId: number, contentTypeId: string, itemId: string) =>
  `${userId}\u0000${contentTypeId}\u0000${itemId}`;

/** Reads active follows from a {@link loadActiveFollows} result. */
export type ActiveFollowLookup = (
  userId: number,
  context: Pick<NotificationFollowContext, "contentTypeId" | "itemId">,
) => NotificationFollowRow | undefined;

/**
 * The active follows of many members across a few records, in one query - a
 * whole fan-out batch or digest page at once. A context of type
 * `MEMBER_FOLLOW_CONTEXT_TYPE` names a followed member by id and reads
 * member follows; any other names a Content Engine record.
 */
export const loadActiveFollows = async (
  db: NotificationsDb,
  wanted: {
    contexts: readonly Pick<
      NotificationFollowContext,
      "contentTypeId" | "itemId"
    >[];
    userIds: readonly number[];
  },
): Promise<ActiveFollowLookup> => {
  const userIds = [...new Set(wanted.userIds)];
  const isMember = (context: { contentTypeId: string }) =>
    context.contentTypeId === MEMBER_FOLLOW_CONTEXT_TYPE;
  const records = new Map(
    wanted.contexts
      .filter(context => !isMember(context))
      .map(context => [
        `${context.contentTypeId}\u0000${context.itemId}`,
        context,
      ]),
  );
  const members = [
    ...new Set(
      wanted.contexts
        .filter(context => isMember(context) && /^\d+$/.test(context.itemId))
        .map(context => Number(context.itemId)),
    ),
  ];
  const found = new Map<string, NotificationFollowRow>();

  if (userIds.length > 0 && members.length > 0) {
    const rows = await db
      .select({
        deliverFrom: core_user_follows.deliverFrom,
        email: core_user_follows.email,
        followedAt: core_user_follows.followedAt,
        followingId: core_user_follows.followingId,
        inApp: core_user_follows.inApp,
        userId: core_user_follows.followerId,
      })
      .from(core_user_follows)
      .where(
        and(
          inArray(core_user_follows.followerId, userIds),
          inArray(core_user_follows.followingId, members),
          isNull(core_user_follows.unfollowedAt),
        ),
      );
    for (const row of rows) {
      found.set(
        followKey(
          row.userId,
          MEMBER_FOLLOW_CONTEXT_TYPE,
          String(row.followingId),
        ),
        deliveringRow(row),
      );
    }
  }

  if (userIds.length > 0 && records.size > 0) {
    const rows = await db
      .select({
        contentTypeId: core_content_follows.contentTypeId,
        deliverFrom: core_content_follows.deliverFrom,
        email: core_content_follows.email,
        followedAt: core_content_follows.followedAt,
        inApp: core_content_follows.inApp,
        itemId: core_content_follows.itemId,
        userId: core_content_follows.userId,
      })
      .from(core_content_follows)
      .where(
        and(
          inArray(core_content_follows.userId, userIds),
          isNull(core_content_follows.unfollowedAt),
          or(
            ...[...records.values()].map(record =>
              and(
                eq(core_content_follows.contentTypeId, record.contentTypeId),
                eq(core_content_follows.itemId, record.itemId),
              ),
            ),
          ),
        ),
      );
    for (const row of rows) {
      found.set(
        followKey(row.userId, row.contentTypeId, row.itemId),
        deliveringRow(row),
      );
    }
  }

  return (userId, context) =>
    found.get(followKey(userId, context.contentTypeId, context.itemId));
};
