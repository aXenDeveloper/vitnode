import type { SQL } from "drizzle-orm";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { RegisteredNotificationType } from "@/lib/notifications/registry";
import type { NotificationStateMessage } from "@/lib/notifications/types";

import {
  core_notification_deliveries,
  core_notification_events,
  core_notification_receipts,
  core_notification_user_state,
  core_notifications,
} from "@/database/notifications";
import { core_users } from "@/database/users";
import { resolveFollowPreferences } from "@/lib/notifications/follow";
import { resolveRecipientNotificationChannels } from "@/lib/notifications/preferences";
import { parseStoredNotificationData } from "@/lib/notifications/registry";
import { filterRecipientsForActor } from "@/lib/user-blocks/server";

import type { NotificationEventRow } from "./render";
import type {
  NotificationsContext,
  NotificationsDb,
  NotificationSettingsSnapshot,
} from "./shared";

import { dispatchEmailDrain } from "./email-queue";
import { failEvent, nextCandidates } from "./fanout-batch";
import { loadActiveFollows, notificationFollowContextOf } from "./follow";
import { queueNotificationPush, withPushSubscriptions } from "./push";
import { checkNotificationAccess, notificationEventColumns } from "./render";
import {
  getNotificationRegistry,
  getNotificationWorkers,
  isEmailConfigured,
  isPushConfigured,
  loadNotificationSettings,
  logNotificationError,
  sendNotificationStates,
} from "./shared";

type StateUpdate = NotificationStateMessage & { userId: number };

export const valuesList = (rows: SQL[][]): SQL =>
  sql.join(
    rows.map(row => sql`(${sql.join(row, sql`, `)})`),
    sql`, `,
  );

export const lockUserStates = async (
  tx: NotificationsDb,
  userIds: number[],
) => {
  const userIdsInLockOrder = [...new Set(userIds)].sort((a, b) => a - b);
  if (userIdsInLockOrder.length === 0) return [];

  await tx
    .insert(core_notification_user_state)
    .values(userIdsInLockOrder.map(userId => ({ userId })))
    .onConflictDoNothing();

  return await tx
    .select({
      followPreferences: core_notification_user_state.followPreferences,
      preferences: core_notification_user_state.preferences,
      userId: core_notification_user_state.userId,
    })
    .from(core_notification_user_state)
    .where(inArray(core_notification_user_state.userId, userIdsInLockOrder))
    .orderBy(asc(core_notification_user_state.userId))
    .for("update");
};

export const applyUnreadDeltas = async (
  tx: NotificationsDb,
  deltas: Map<number, number>,
  reason: NotificationStateMessage["reason"],
  notificationId?: number,
): Promise<StateUpdate[]> => {
  if (deltas.size === 0) return [];

  const byDelta = new Map<number, number[]>();
  for (const [userId, delta] of deltas) {
    const bucket = byDelta.get(delta);
    if (bucket) bucket.push(userId);
    else byDelta.set(delta, [userId]);
  }

  const updates: StateUpdate[] = [];
  for (const [delta, userIds] of byDelta) {
    // One connection: a transaction runs its queries in order anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const rows = await tx
      .update(core_notification_user_state)
      .set({
        revision: sql`${core_notification_user_state.revision} + 1`,
        unreadCount: sql`GREATEST(0, ${core_notification_user_state.unreadCount} + ${delta})`,
        updatedAt: new Date(),
      })
      .where(inArray(core_notification_user_state.userId, userIds))
      .returning({
        revision: core_notification_user_state.revision,
        unread: core_notification_user_state.unreadCount,
        userId: core_notification_user_state.userId,
      });

    updates.push(
      ...rows.map(row => ({
        ...row,
        reason,
        ...(notificationId === undefined ? {} : { notificationId }),
      })),
    );
  }

  return updates;
};

interface BatchResult {
  delivered: number;
  done: boolean;
  states: StateUpdate[];
}

const filterRecipients = async ({
  c,
  candidates,
  data,
  event,
  registered,
}: {
  c: NotificationsContext;
  candidates: number[];
  data: unknown;
  event: NotificationEventRow;
  registered: RegisteredNotificationType;
}) => {
  const notSelf = candidates.filter(
    id => event.allowSelf || id !== event.actorId,
  );
  if (notSelf.length === 0) return [];

  const existing = await c
    .get("db")
    .select({ id: core_users.id })
    .from(core_users)
    .where(inArray(core_users.id, notSelf));
  const present = existing.map(row => row.id);
  // Members who ignore or block the actor get nothing they caused, except
  // mandatory notices (warnings, suspensions), which always arrive.
  const eligible =
    event.actorId === null || registered.definition.mandatory
      ? present
      : await filterRecipientsForActor(c, {
          actorId: event.actorId,
          recipients: present,
        });
  if (eligible.length === 0) return [];

  const allowed = await checkNotificationAccess({
    c,
    data,
    event,
    registered,
    userIds: eligible,
  });

  return eligible.filter(id => allowed.has(id));
};

const processBatch = async (
  c: NotificationsContext,
  tx: NotificationsDb,
  eventId: number,
  settings: NotificationSettingsSnapshot,
): Promise<BatchResult> => {
  const { fanoutBatchSize } = getNotificationWorkers(c);
  const { recipientCursor, recipientIds } = core_notification_events;
  // Only this batch's slice of `recipientIds` (up to 100k ids) leaves the
  // database, so a large audience costs linear, not quadratic, transfer. Arrays
  // are 1-based and the bounds inclusive: `[cursor + 1 : cursor + size]` is
  // exactly JS `slice(cursor, cursor + size)`, clamped at the end the same way.
  // `array_to_string` hands it over as text, sidestepping driver array parsing.
  const [row] = await tx
    .select({
      event: notificationEventColumns,
      recipientCount: sql<number>`cardinality(${recipientIds})`.mapWith(Number),
      slice: sql<string>`array_to_string(${recipientIds}[(${recipientCursor} + 1):(${recipientCursor} + ${fanoutBatchSize}::integer)], ',')`,
    })
    .from(core_notification_events)
    .where(eq(core_notification_events.id, eventId))
    .for("update");

  if (
    !row ||
    row.event.status === "completed" ||
    row.event.status === "failed"
  ) {
    return { delivered: 0, done: true, states: [] };
  }
  const { event } = row;

  const registered = getNotificationRegistry(c).get(event.type);
  if (registered?.pluginId !== event.pluginId) {
    await failEvent(tx, event.id, "Notification type is not registered.");

    return { delivered: 0, done: true, states: [] };
  }

  const { definition } = registered;
  const data = parseStoredNotificationData(
    definition,
    event.data,
    event.schemaVersion,
  );
  if (data === null) {
    await failEvent(tx, event.id, "Event data no longer matches its schema.");

    return { delivered: 0, done: true, states: [] };
  }

  const candidates = nextCandidates(event, row);
  const eligible = await filterRecipients({
    c,
    candidates: candidates.userIds,
    data,
    event,
    registered,
  });

  const now = new Date();
  const states: StateUpdate[] = [];
  let delivered = 0;

  const locked = await lockUserStates(tx, eligible);
  const emailConfigured = isEmailConfigured(c);
  const pushConfigured = isPushConfigured(c);
  const policy = settings.policies.get(definition.id);
  // A follow is read again for every batch: a member who unfollowed, or
  // followed only after the event, gets nothing through it.
  const followContext = notificationFollowContextOf(
    registered,
    event,
    data,
    error => {
      void logNotificationError(
        c,
        `The follow hook of "${definition.id}" failed, so follows were not applied`,
        error,
      );
    },
  );
  const followOf = followContext
    ? await loadActiveFollows(tx, {
        contexts: [followContext],
        userIds: locked.map(row => row.userId),
      })
    : null;
  const channels = new Map(
    locked.map(row => [
      row.userId,
      resolveRecipientNotificationChannels({
        definition,
        emailConfigured,
        follow:
          followContext && followOf
            ? {
                context: followContext,
                emailEnabled: resolveFollowPreferences(row.followPreferences)
                  .followEmailEnabled,
                row: followOf(row.userId, followContext),
              }
            : undefined,
        policy,
        preference: row.preferences[definition.id],
        pushConfigured,
      }),
    ]),
  );

  // Push only counts for members with a browser to send to.
  const pushUsers = await withPushSubscriptions(
    tx,
    [...channels].filter(([, ch]) => ch.push).map(([userId]) => userId),
  );

  const receiving = [...channels].filter(
    ([userId, channel]) =>
      channel.inApp || channel.email !== "none" || pushUsers.has(userId),
  );

  if (receiving.length > 0) {
    const inserted = await tx
      .insert(core_notification_receipts)
      .values(
        receiving.map(([userId, channel]) => ({
          createdAt: now,
          emailPending: channel.email !== "none",
          eventId: event.id,
          userId,
        })),
      )
      .onConflictDoNothing()
      .returning({ userId: core_notification_receipts.userId });

    const firstTimeRecipients = inserted
      .map(row => row.userId)
      .sort((a, b) => a - b);
    const inApp = firstTimeRecipients.filter(
      userId => channels.get(userId)?.inApp,
    );

    if (inApp.length > 0) {
      const groupKey = event.groupKey ?? `event:${event.id}`;
      const groupBucket =
        event.groupKey && definition.grouping
          ? Math.floor(
              event.createdAt.getTime() /
                (definition.grouping.windowMinutes * 60_000),
            )
          : 0;

      const previous = await tx
        .select({
          activitySeq: core_notifications.activitySeq,
          archivedAt: core_notifications.archivedAt,
          readSeq: core_notifications.readSeq,
          userId: core_notifications.userId,
        })
        .from(core_notifications)
        .where(
          and(
            inArray(core_notifications.userId, inApp),
            eq(core_notifications.pluginId, event.pluginId),
            eq(core_notifications.type, event.type),
            eq(core_notifications.groupKey, groupKey),
            eq(core_notifications.groupBucket, groupBucket),
          ),
        );
      const wasCounted = new Map(
        previous.map(row => [
          row.userId,
          row.archivedAt === null && row.readSeq < row.activitySeq,
        ]),
      );

      const items = await tx
        .insert(core_notifications)
        .values(
          inApp.map(userId => ({
            activitySeq: 1,
            category: definition.category,
            createdAt: now,
            eventCount: 1,
            groupBucket,
            groupKey,
            lastActivityAt: now,
            latestEventId: event.id,
            pluginId: event.pluginId,
            readSeq: 0,
            subjectId: event.subjectId,
            subjectType: event.subjectType,
            type: event.type,
            userId,
          })),
        )
        .onConflictDoUpdate({
          set: {
            activitySeq: sql`${core_notifications.activitySeq} + 1`,
            archivedAt: null,
            eventCount: sql`${core_notifications.eventCount} + 1`,
            lastActivityAt: sql`excluded."lastActivityAt"`,
            latestEventId: sql`excluded."latestEventId"`,
          },
          target: [
            core_notifications.userId,
            core_notifications.pluginId,
            core_notifications.type,
            core_notifications.groupKey,
            core_notifications.groupBucket,
          ],
        })
        .returning({
          activitySeq: core_notifications.activitySeq,
          id: core_notifications.id,
          userId: core_notifications.userId,
        });

      await tx.execute(sql`
        UPDATE ${core_notification_receipts} AS r
        SET "notificationId" = v.nid, "seq" = v.seq
        FROM (VALUES ${valuesList(
          items.map(item => [
            sql`${item.userId}::integer`,
            sql`${item.id}::bigint`,
            sql`${item.activitySeq}::integer`,
          ]),
        )}) AS v(uid, nid, seq)
        WHERE r."eventId" = ${event.id} AND r."userId" = v.uid
      `);

      const deltas = new Map(
        inApp.map(userId => [userId, wasCounted.get(userId) ? 0 : 1]),
      );
      const itemIdOf = new Map(items.map(item => [item.userId, item.id]));
      const created = await applyUnreadDeltas(tx, deltas, "created");
      states.push(
        ...created.map(update => ({
          ...update,
          notificationId: itemIdOf.get(update.userId),
        })),
      );
      delivered = inApp.length;
    }

    await queueNotificationPush(c, tx, {
      eventId: event.id,
      userIds: firstTimeRecipients.filter(userId => pushUsers.has(userId)),
    });

    const immediate = firstTimeRecipients.filter(
      userId => channels.get(userId)?.email === "immediate",
    );
    if (immediate.length > 0) {
      const deliveries = await tx
        .insert(core_notification_deliveries)
        .values(
          immediate.map(userId => ({
            availableAt: now,
            channel: "email" as const,
            createdAt: now,
            eventId: event.id,
            idempotencyKey: `immediate:${event.id}:${userId}`,
            mode: "immediate" as const,
            updatedAt: now,
            userId,
          })),
        )
        .onConflictDoNothing()
        .returning({
          id: core_notification_deliveries.id,
          userId: core_notification_deliveries.userId,
        });

      if (deliveries.length > 0) {
        await tx.execute(sql`
          UPDATE ${core_notification_receipts} AS r
          SET "emailDeliveryId" = v.did
          FROM (VALUES ${valuesList(
            deliveries.map(row => [
              sql`${row.userId}::integer`,
              sql`${row.id}::bigint`,
            ]),
          )}) AS v(uid, did)
          WHERE r."eventId" = ${event.id} AND r."userId" = v.uid
        `);
        await dispatchEmailDrain(c, tx);
      }
    }
  }

  await tx
    .update(core_notification_events)
    .set({
      completedAt: candidates.done ? now : null,
      deliveredCount: sql`${core_notification_events.deliveredCount} + ${delivered}`,
      lastError: null,
      recipientCursor: candidates.recipientCursor,
      status: candidates.done ? "completed" : "processing",
    })
    .where(eq(core_notification_events.id, event.id));

  return { delivered, done: candidates.done, states };
};

interface FanoutResult {
  batches: number;
  delivered: number;
  done: boolean;
  paused?: boolean;
}

export const processNotificationEvent = async (
  c: NotificationsContext,
  eventId: number,
  { timeBudgetMs = 20_000 }: { timeBudgetMs?: number } = {},
): Promise<FanoutResult> => {
  const db = c.get("db");
  const settings = await loadNotificationSettings(db);
  const deadline = Date.now() + timeBudgetMs;
  const progress: FanoutResult = { batches: 0, delivered: 0, done: false };
  if (settings.global.paused) return { ...progress, done: true, paused: true };

  while (!progress.done) {
    const batch = await db.transaction(
      async tx => await processBatch(c, tx, eventId, settings),
    );
    sendNotificationStates(c, batch.states);

    progress.batches += 1;
    progress.delivered += batch.delivered;
    progress.done = batch.done;

    if (!progress.done && Date.now() >= deadline) break;
  }

  return progress;
};
