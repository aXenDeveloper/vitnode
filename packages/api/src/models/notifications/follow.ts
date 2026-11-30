import { and, eq, inArray, isNull, or } from "drizzle-orm";

import type {
  NotificationFollowContext,
  NotificationFollowRow,
} from "@/lib/notifications/preferences";
import type { RegisteredNotificationType } from "@/lib/notifications/registry";

import { core_content_follows } from "@/database/content-follows";

import type { NotificationEventRow } from "./render";
import type { NotificationsDb } from "./shared";

/** The follow context of a stored event, or `null` when its type has none. */
export const notificationFollowContextOf = (
  registered: RegisteredNotificationType,
  event: Pick<NotificationEventRow, "subjectId" | "subjectType">,
  data: unknown,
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
  } catch {
    return null;
  }
};

const followKey = (userId: number, contentTypeId: string, itemId: string) =>
  `${userId}\u0000${contentTypeId}\u0000${itemId}`;

/** Reads active follows from a {@link loadActiveFollows} result. */
export type ActiveFollowLookup = (
  userId: number,
  context: Pick<NotificationFollowContext, "contentTypeId" | "itemId">,
) => NotificationFollowRow | undefined;

/**
 * The active follows of many members across a few records, in one query - a
 * whole fan-out batch or digest page at once.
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
  const records = new Map(
    wanted.contexts.map(context => [
      `${context.contentTypeId}\u0000${context.itemId}`,
      context,
    ]),
  );
  const found = new Map<string, NotificationFollowRow>();

  if (userIds.length > 0 && records.size > 0) {
    const rows = await db
      .select({
        contentTypeId: core_content_follows.contentTypeId,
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
      found.set(followKey(row.userId, row.contentTypeId, row.itemId), row);
    }
  }

  return (userId, context) =>
    found.get(followKey(userId, context.contentTypeId, context.itemId));
};
