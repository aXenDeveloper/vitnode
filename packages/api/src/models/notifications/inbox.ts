import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type {
  NotificationState,
  NotificationStateMessage,
  NotificationSubject,
} from "@/lib/notifications/types";

import {
  core_notification_events,
  core_notification_receipts,
  core_notification_user_state,
  core_notifications,
} from "@/database/notifications";
import { withPagination } from "@/lib/with-pagination";

import type { NotificationActor, NotificationEventRow } from "./render";
import type { NotificationsContext, NotificationsDb } from "./shared";

import { applyUnreadDeltas, lockUserStates, valuesList } from "./fanout";
import {
  checkNotificationAccess,
  createTranslatorCache,
  loadActorSummaries,
  notificationEventColumns,
  presentNotification,
  resolveEvent,
} from "./render";
import { logNotificationError, sendNotificationStates } from "./shared";

type StateUpdate = NotificationStateMessage & { userId: number };

export const UNREAD_SQL = sql`${core_notifications.archivedAt} IS NULL AND ${core_notifications.readSeq} < ${core_notifications.activitySeq}`;

export interface NotificationListItem {
  activitySeq: number;
  actorCount: number;
  actors: NotificationActor[];
  body: null | string;
  category: string;
  createdAt: Date;
  eventCount: number;
  id: number;
  lastActivityAt: Date;
  pluginId: string;
  readAt: Date | null;
  subject: NotificationSubject | null;
  target: null | string;
  title: string;
  type: string;
  unread: boolean;
}

export interface NotificationListPage {
  items: NotificationListItem[];
  nextCursor: null | string;
}

// `lastActivityAt` is a microsecond `timestamp`, so the cursor carries the
// database's own `::text` of it: a millisecond `Date` would round the boundary
// down and skip every row in the lost microseconds.
const TIMESTAMP_TEXT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;
const cursorSchema = z.object({
  id: z.number().int(),
  ts: z.string().regex(TIMESTAMP_TEXT),
});

const encodeCursor = (cursor: z.infer<typeof cursorSchema>): string =>
  Buffer.from(JSON.stringify(cursor)).toString("base64url");

const parseCursorJson = (raw: string): unknown => {
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

type PresentedListItem = "gone" | "skipped" | NotificationListItem;

const removeGoneItems = async (
  c: NotificationsContext,
  userId: number,
  gone: readonly { eventId: number; id: number }[],
) => {
  try {
    await removeNotificationItems(c, {
      where: and(
        eq(core_notifications.userId, userId),
        or(
          ...gone.map(({ eventId, id }) =>
            and(
              eq(core_notifications.id, id),
              eq(core_notifications.latestEventId, eventId),
            ),
          ),
        ),
      ),
    });
  } catch (error) {
    void logNotificationError(
      c,
      "Failed to remove unavailable inbox items",
      error,
    );
  }
};

const decodeCursor = (raw: string) => {
  const cursor = cursorSchema.safeParse(parseCursorJson(raw));
  if (!cursor.success) {
    throw new HTTPException(400, { message: "Invalid pagination cursor." });
  }

  // A row comparison, unlike the equivalent `a < x OR (a = x AND id < y)`, is
  // something Postgres can seek the `(userId, lastActivityAt, id)` index with.
  return sql`(${core_notifications.lastActivityAt}, ${core_notifications.id}) < (${cursor.data.ts}::timestamp, ${cursor.data.id}::bigint)`;
};

export const getNotificationState = async (
  db: NotificationsDb,
  userId: number,
): Promise<NotificationState> => {
  const [row] = await db
    .select({
      revision: core_notification_user_state.revision,
      unread: core_notification_user_state.unreadCount,
    })
    .from(core_notification_user_state)
    .where(eq(core_notification_user_state.userId, userId))
    .limit(1);

  return row ?? { revision: 0, unread: 0 };
};

interface NotificationRow {
  event: NotificationEventRow;
  item: typeof core_notifications.$inferSelect;
}

const presentNotificationRows = async (
  c: NotificationsContext,
  {
    language,
    page,
    userId,
  }: {
    language?: string;
    page: readonly NotificationRow[];
    userId: number;
  },
): Promise<NotificationListItem[]> => {
  const summaries = await loadActorSummaries(
    c,
    page.map(row => row.item.id),
  );
  const translator = createTranslatorCache(c);
  const { locale, t } = await translator(language);

  const presentItem = async ({
    event,
    item,
  }: NotificationRow): Promise<PresentedListItem> => {
    const resolved = resolveEvent(c, event);
    if (!resolved) return "gone";
    const actors = summaries.get(item.id) ?? { actorCount: 0, actors: [] };

    try {
      const allowed = await checkNotificationAccess({
        c,
        data: resolved.data,
        event,
        // A grouped item outlives its latest actor while others remain.
        hasActor: actors.actorCount > 0,
        registered: resolved.registered,
        userIds: [userId],
      });
      if (!allowed.has(userId)) return "gone";
    } catch (error) {
      void logNotificationError(
        c,
        `The access check of "${event.type}" failed, so the item was left out`,
        error,
      );

      return "skipped";
    }

    const presented = presentNotification(c, {
      actors,
      data: resolved.data,
      event,
      eventCount: item.eventCount,
      locale,
      registered: resolved.registered,
      t,
    });
    if (!presented) return "skipped";

    return {
      activitySeq: item.activitySeq,
      actorCount: actors.actorCount,
      actors: actors.actors,
      body: presented.body ?? null,
      category: item.category,
      createdAt: item.createdAt,
      eventCount: item.eventCount,
      id: item.id,
      lastActivityAt: item.lastActivityAt,
      pluginId: item.pluginId,
      readAt: item.readAt,
      subject:
        item.subjectType && item.subjectId
          ? { id: item.subjectId, type: item.subjectType }
          : null,
      target: presented.target,
      title: presented.title,
      type: item.type,
      unread: item.readSeq < item.activitySeq,
    };
  };

  const presented = await Promise.all(page.map(presentItem));
  const gone = page
    .filter((_, index) => presented[index] === "gone")
    .map(({ event, item }) => ({ eventId: event.id, id: item.id }));
  if (gone.length > 0) await removeGoneItems(c, userId, gone);

  return presented.filter(result => typeof result !== "string");
};

export const listNotifications = async (
  c: NotificationsContext,
  {
    category,
    cursor,
    language,
    limit,
    type,
    unreadOnly,
    userId,
  }: {
    category?: string;
    cursor?: string;
    language?: string;
    limit: number;
    type?: string;
    unreadOnly?: boolean;
    userId: number;
  },
): Promise<NotificationListPage> => {
  const after = cursor ? decodeCursor(cursor) : undefined;

  const rows = await c
    .get("db")
    .select({
      cursorAt: sql<string>`${core_notifications.lastActivityAt}::text`,
      event: notificationEventColumns,
      item: core_notifications,
    })
    .from(core_notifications)
    .innerJoin(
      core_notification_events,
      eq(core_notification_events.id, core_notifications.latestEventId),
    )
    .where(
      and(
        eq(core_notifications.userId, userId),
        isNull(core_notifications.archivedAt),
        unreadOnly ? UNREAD_SQL : undefined,
        category ? eq(core_notifications.category, category) : undefined,
        type ? eq(core_notifications.type, type) : undefined,
        after,
      ),
    )
    .orderBy(
      desc(core_notifications.lastActivityAt),
      desc(core_notifications.id),
    )
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const items = await presentNotificationRows(c, {
    language,
    page,
    userId,
  });

  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({ id: last.item.id, ts: last.cursorAt })
        : null,
  };
};

export const NOTIFICATION_TABLE_ORDER_BY = [
  "lastActivityAt",
  "category",
] as const;

export type NotificationTableOrderBy =
  (typeof NOTIFICATION_TABLE_ORDER_BY)[number];

/**
 * One numbered page of the signed-in user's inbox with totals, for the
 * notifications table. Archived items never count. Items whose source is gone
 * are dropped from the page and removed, so a page can hold fewer rows than
 * `pageSize` until the next read.
 */
export const listNotificationsTable = async (
  c: NotificationsContext,
  {
    categories,
    language,
    order,
    orderBy,
    query,
    status,
    userId,
  }: {
    categories: string[];
    language?: string;
    order: "asc" | "desc";
    orderBy: NotificationTableOrderBy;
    query: { cursor?: string; first?: string; last?: string; page?: string };
    status?: "read" | "unread";
    userId: number;
  },
) => {
  const { edges, pageInfo } = await withPagination({
    c,
    orderBy: { column: core_notifications[orderBy], order },
    params: { query },
    primaryCursor: core_notifications.id,
    query: async ({ cursorSelection, limit, offset, orderBy: order, where }) =>
      await c
        .get("db")
        .select({
          ...cursorSelection,
          event: notificationEventColumns,
          id: core_notifications.id,
          item: core_notifications,
        })
        .from(core_notifications)
        .innerJoin(
          core_notification_events,
          eq(core_notification_events.id, core_notifications.latestEventId),
        )
        .where(where)
        .orderBy(order)
        .limit(limit)
        .offset(offset),
    table: core_notifications,
    where: and(
      eq(core_notifications.userId, userId),
      isNull(core_notifications.archivedAt),
      status === "unread" ? UNREAD_SQL : undefined,
      status === "read"
        ? sql`${core_notifications.readSeq} >= ${core_notifications.activitySeq}`
        : undefined,
      categories.length > 0
        ? inArray(core_notifications.category, categories)
        : undefined,
    ),
  });

  const items = await presentNotificationRows(c, {
    language,
    page: edges,
    userId,
  });

  return { edges: items, pageInfo: { ...pageInfo, count: items.length } };
};

type ItemRow = typeof core_notifications.$inferSelect;

const USERS_PER_RECONCILE_BATCH = 200;
const ITEMS_PER_REMOVE_BATCH = 500;

const isCounted = (
  item: Pick<ItemRow, "activitySeq" | "archivedAt" | "readSeq">,
) => item.archivedAt === null && item.readSeq < item.activitySeq;

const changeItemUnderUserLock = async (
  c: NotificationsContext,
  {
    change,
    notificationId,
    reason,
    userId,
  }: {
    change: (item: ItemRow, now: Date) => null | Partial<ItemRow>;
    notificationId: number;
    reason: NotificationStateMessage["reason"];
    userId: number;
  },
): Promise<NotificationState> => {
  const { state, update } = await c.get("db").transaction(async tx => {
    await lockUserStates(tx, [userId]);

    const [item] = await tx
      .select()
      .from(core_notifications)
      .where(
        and(
          eq(core_notifications.id, notificationId),
          eq(core_notifications.userId, userId),
        ),
      )
      .limit(1);
    if (!item) throw new HTTPException(404);

    const now = new Date();
    const patch = change(item, now);
    if (!patch)
      return { state: await getNotificationState(tx, userId), update: null };

    await tx
      .update(core_notifications)
      .set(patch)
      .where(eq(core_notifications.id, item.id));

    const delta =
      Number(isCounted({ ...item, ...patch })) - Number(isCounted(item));
    const [update] = await applyUnreadDeltas(
      tx,
      new Map([[userId, delta]]),
      reason,
      item.id,
    );

    return { state: update, update };
  });

  if (update) sendNotificationStates(c, [update]);

  return { revision: state.revision, unread: state.unread };
};

export const markNotificationRead = async (
  c: NotificationsContext,
  args: { notificationId: number; throughSeq?: number; userId: number },
): Promise<NotificationState> =>
  await changeItemUnderUserLock(c, {
    change: (item, now) => {
      const boundary = Math.min(
        args.throughSeq ?? item.activitySeq,
        item.activitySeq,
      );
      if (item.readSeq >= boundary) return null;

      return { readAt: now, readSeq: boundary };
    },
    notificationId: args.notificationId,
    reason: "read",
    userId: args.userId,
  });

export const markNotificationUnread = async (
  c: NotificationsContext,
  args: { notificationId: number; userId: number },
): Promise<NotificationState> =>
  await changeItemUnderUserLock(c, {
    change: item =>
      item.readSeq < item.activitySeq
        ? null
        : { readAt: null, readSeq: item.activitySeq - 1 },
    notificationId: args.notificationId,
    reason: "unread",
    userId: args.userId,
  });

export const archiveNotification = async (
  c: NotificationsContext,
  args: { notificationId: number; userId: number },
): Promise<NotificationState> =>
  await changeItemUnderUserLock(c, {
    change: (item, now) => (item.archivedAt ? null : { archivedAt: now }),
    notificationId: args.notificationId,
    reason: "archived",
    userId: args.userId,
  });

export const markAllNotificationsRead = async (
  c: NotificationsContext,
  { category, userId }: { category?: string; userId: number },
): Promise<NotificationState & { marked: number }> => {
  const { marked, state, update } = await c.get("db").transaction(async tx => {
    await lockUserStates(tx, [userId]);
    const now = new Date();

    const markedItems = await tx
      .update(core_notifications)
      .set({ readAt: now, readSeq: sql`${core_notifications.activitySeq}` })
      .where(
        and(
          eq(core_notifications.userId, userId),
          UNREAD_SQL,
          category ? eq(core_notifications.category, category) : undefined,
        ),
      )
      .returning({ id: core_notifications.id });

    if (markedItems.length === 0) {
      return {
        marked: 0,
        state: await getNotificationState(tx, userId),
        update: null,
      };
    }

    const [update] = await applyUnreadDeltas(
      tx,
      new Map([[userId, -markedItems.length]]),
      "read_all",
    );

    return { marked: markedItems.length, state: update, update };
  });

  if (update) sendNotificationStates(c, [update]);

  return { marked, revision: state.revision, unread: state.unread };
};

export const reconcileNotificationCounts = async (
  c: NotificationsContext,
  userIds: number[],
): Promise<{ checked: number; corrected: number }> => {
  let corrected = 0;
  const updates: StateUpdate[] = [];

  for (
    let index = 0;
    index < userIds.length;
    index += USERS_PER_RECONCILE_BATCH
  ) {
    const chunk = userIds.slice(index, index + USERS_PER_RECONCILE_BATCH);
    const changed = await c.get("db").transaction(async tx => {
      await lockUserStates(tx, chunk);

      return await tx.execute<{
        revision: number | string;
        unread: number;
        userId: number;
      }>(sql`
        UPDATE ${core_notification_user_state} AS s
        SET "unreadCount" = actual.count,
            "revision" = s."revision" + 1,
            "updatedAt" = now()
        FROM (
          SELECT u.id AS "userId", count(n.id)::integer AS count
          FROM unnest(ARRAY[${sql.join(
            chunk.map(id => sql`${id}::integer`),
            sql`, `,
          )}]) AS u(id)
          LEFT JOIN ${core_notifications} AS n
            ON n."userId" = u.id
           AND n."archivedAt" IS NULL
           AND n."readSeq" < n."activitySeq"
          GROUP BY u.id
        ) AS actual
        WHERE s."userId" = actual."userId"
          AND s."unreadCount" <> actual.count
        RETURNING s."userId" AS "userId", s."unreadCount" AS unread, s."revision" AS revision
      `);
    });

    const rows = [...changed];
    corrected += rows.length;
    updates.push(
      ...rows.map(row => ({
        reason: "reconciled" as const,
        revision: Number(row.revision),
        unread: row.unread,
        userId: row.userId,
      })),
    );
  }

  sendNotificationStates(c, updates);

  return { checked: userIds.length, corrected };
};

// Caller holds the user locks. Recheck retention predicates under the lock.
const deleteInboxItems = async (
  tx: NotificationsDb,
  ids: number[],
  deltas: Map<number, number>,
  where?: ReturnType<typeof and>,
) => {
  const items = await tx
    .delete(core_notifications)
    .where(and(where, inArray(core_notifications.id, ids)))
    .returning({
      activitySeq: core_notifications.activitySeq,
      archivedAt: core_notifications.archivedAt,
      readSeq: core_notifications.readSeq,
      userId: core_notifications.userId,
    });
  for (const item of items) {
    deltas.set(
      item.userId,
      (deltas.get(item.userId) ?? 0) - Number(isCounted(item)),
    );
  }
  return items.length;
};

export const removeNotificationItems = async (
  c: NotificationsContext,
  { where }: { where: ReturnType<typeof and> },
): Promise<number> => {
  let removed = 0;

  for (;;) {
    // Item ids in `lastActivityAt` order, so the retention sweep walks the
    // `last_activity` index a page at a time.
    const targets = await c
      .get("db")
      .select({ id: core_notifications.id, userId: core_notifications.userId })
      .from(core_notifications)
      .where(where)
      .orderBy(asc(core_notifications.lastActivityAt))
      .limit(ITEMS_PER_REMOVE_BATCH);
    if (targets.length === 0) break;

    const batch = await c.get("db").transaction(async tx => {
      await lockUserStates(
        tx,
        targets.map(row => row.userId),
      );

      const deltas = new Map<number, number>();
      const count = await deleteInboxItems(
        tx,
        targets.map(row => row.id),
        deltas,
        where,
      );
      return {
        count,
        updates: await applyUnreadDeltas(tx, deltas, "removed"),
      };
    });

    sendNotificationStates(c, batch.updates);
    removed += batch.count;
    if (targets.length < ITEMS_PER_REMOVE_BATCH || batch.count === 0) break;
  }

  return removed;
};

const refreshDetachedItems = async (
  tx: NotificationsDb,
  ids: number[],
  perItem: ReadonlyMap<number, number>,
  deltas: Map<number, number>,
) => {
  const receipts = core_notification_receipts;
  const latest = await tx
    .selectDistinctOn([receipts.notificationId], {
      id: receipts.notificationId,
      eventId: receipts.eventId,
      subjectId: core_notification_events.subjectId,
      subjectType: core_notification_events.subjectType,
    })
    .from(receipts)
    .innerJoin(
      core_notification_events,
      eq(core_notification_events.id, receipts.eventId),
    )
    .where(and(inArray(receipts.notificationId, ids), isNotNull(receipts.seq)))
    .orderBy(asc(receipts.notificationId), desc(receipts.seq));

  const empty = new Set(ids);
  if (latest.length) {
    const rows = latest.map(row => {
      // IN excludes NULL (email-only receipts).
      const id = Number(row.id);
      empty.delete(id);
      return [
        sql`${id}::bigint`,
        sql`${perItem.get(id)}::integer`,
        sql`${row.eventId}::bigint`,
        sql`${row.subjectId}::text`,
        sql`${row.subjectType}::text`,
      ];
    });
    await tx.execute(sql`UPDATE ${core_notifications} AS n
     SET "eventCount" = greatest(n."eventCount" - v.dropped, 1),
         "latestEventId" = v.event_id, "subjectId" = v.subject_id, "subjectType" = v.subject_type
     FROM (VALUES ${valuesList(rows)}) AS v(id, dropped, event_id, subject_id, subject_type)
     WHERE n.id = v.id`);
  }
  const removed = empty.size
    ? await deleteInboxItems(tx, [...empty], deltas)
    : 0;
  return { removed, updated: latest.length };
};

/**
 * Takes events out of every inbox item they contributed to - for events about
 * something that no longer exists. An item with no other contribution left is
 * deleted; a grouped item keeps its other events, points at the newest one
 * and counts one fewer. Pending emails for those events are dropped with
 * their receipts. The events themselves stay until retention removes them.
 *
 * @returns How many items were deleted and how many were kept with fewer events.
 */
export const detachNotificationEvents = async (
  c: NotificationsContext,
  eventIds: readonly number[],
): Promise<{ removed: number; updated: number }> => {
  let removed = 0;
  let updated = 0;

  for (
    let start = 0;
    start < eventIds.length;
    start += ITEMS_PER_REMOVE_BATCH
  ) {
    const chunk = eventIds.slice(start, start + ITEMS_PER_REMOVE_BATCH);
    const receipts = core_notification_receipts;
    const batch = await c.get("db").transaction(async tx => {
      const updates: StateUpdate[] = [];
      let itemsRemoved = 0;
      let itemsUpdated = 0;
      // Keep one transaction per event batch and lock users in ascending
      // order throughout. One event can reach far more than 500 users.
      let after: number | undefined;
      for (;;) {
        const recipients = await tx
          .selectDistinct({ userId: receipts.userId })
          .from(receipts)
          .where(
            and(
              inArray(receipts.eventId, chunk),
              after === undefined ? undefined : gt(receipts.userId, after),
            ),
          )
          .orderBy(asc(receipts.userId))
          .limit(ITEMS_PER_REMOVE_BATCH);
        if (!recipients.length) break;
        const users = recipients.map(row => row.userId);
        after = users[users.length - 1];
        await lockUserStates(tx, users);
        const dropped = await tx
          .delete(core_notification_receipts)
          .where(
            and(
              inArray(core_notification_receipts.eventId, chunk),
              inArray(core_notification_receipts.userId, users),
            ),
          )
          .returning({
            notificationId: core_notification_receipts.notificationId,
          });
        const perItem = new Map<number, number>();
        for (const { notificationId } of dropped) {
          if (notificationId !== null)
            perItem.set(notificationId, (perItem.get(notificationId) ?? 0) + 1);
        }

        const ids = [...perItem.keys()];
        const deltas = new Map<number, number>();
        for (
          let index = 0;
          index < ids.length;
          index += ITEMS_PER_REMOVE_BATCH
        ) {
          const result = await refreshDetachedItems(
            tx,
            ids.slice(index, index + ITEMS_PER_REMOVE_BATCH),
            perItem,
            deltas,
          );
          itemsRemoved += result.removed;
          itemsUpdated += result.updated;
        }
        updates.push(...(await applyUnreadDeltas(tx, deltas, "removed")));
        if (users.length < ITEMS_PER_REMOVE_BATCH) break;
      }
      return { removed: itemsRemoved, updated: itemsUpdated, updates };
    });

    if (batch.updates.length) sendNotificationStates(c, batch.updates);
    removed += batch.removed;
    updated += batch.updated;
  }

  return { removed, updated };
};
