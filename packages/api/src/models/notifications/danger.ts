import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";

import {
  core_notification_deliveries,
  core_notification_events,
  core_notification_receipts,
  core_notification_user_state,
  core_notifications,
} from "@/database/notifications";
import {
  notificationsDeletedAllEvent,
  notificationsEmailsCancelledEvent,
  notificationsPausedEvent,
  notificationsPreferencesResetEvent,
  notificationsReadAllEvent,
  notificationsResumedEvent,
} from "@/events/notifications";
import { notificationsFanoutTask } from "@/modules/notifications/tasks/notifications.task";

import type { NotificationsContext } from "./shared";

import { upsertNotificationSetting } from "./admin";
import { dispatchEmailDrain } from "./email-queue";
import { applyUnreadDeltas, lockUserStates } from "./fanout";
import { removeNotificationItems, UNREAD_SQL } from "./inbox";
import { deleteUnreferencedEvents } from "./maintenance";
import {
  expireNotificationOverviewTotals,
  GLOBAL_SETTINGS_KEY,
  loadNotificationSettings,
  sendNotificationStates,
} from "./shared";

const USERS_PER_BATCH = 200;

const setPaused = async (c: NotificationsContext, paused: boolean) => {
  const { global } = await loadNotificationSettings(c.get("db"));
  await upsertNotificationSetting(c, GLOBAL_SETTINGS_KEY, {
    ...global,
    paused,
  });
};

export const pauseNotifications = async (c: NotificationsContext) => {
  await setPaused(c, true);
  await c.get("events").emit(notificationsPausedEvent, {});
};

export const resumeNotifications = async (
  c: NotificationsContext,
): Promise<{ requeuedEvents: number }> => {
  await setPaused(c, false);

  const waiting = await c
    .get("db")
    .select({ id: core_notification_events.id })
    .from(core_notification_events)
    .where(inArray(core_notification_events.status, ["pending", "processing"]));

  await Promise.all(
    waiting.map(async ({ id }) =>
      c
        .get("queue")
        .dispatch(notificationsFanoutTask, { eventId: id }, { priority: 10 }),
    ),
  );
  await dispatchEmailDrain(c);
  await c
    .get("events")
    .emit(notificationsResumedEvent, { requeuedEvents: waiting.length });

  return { requeuedEvents: waiting.length };
};

export const cancelQueuedNotificationEmails = async (
  c: NotificationsContext,
): Promise<{ cancelled: number }> => {
  const cancelled = await c.get("db").transaction(async tx => {
    const rows = await tx
      .update(core_notification_deliveries)
      .set({
        skipReason: "cancelled",
        status: "skipped",
        updatedAt: new Date(),
      })
      .where(eq(core_notification_deliveries.status, "pending"))
      .returning({ id: core_notification_deliveries.id });

    await tx
      .update(core_notification_receipts)
      .set({ emailPending: false })
      .where(
        and(
          eq(core_notification_receipts.emailPending, true),
          or(
            isNull(core_notification_receipts.emailDeliveryId),
            inArray(
              core_notification_receipts.emailDeliveryId,
              rows.map(row => row.id),
            ),
          ),
        ),
      );

    return rows.length;
  });

  await c
    .get("events")
    .emit(notificationsEmailsCancelledEvent, { count: cancelled });

  return { cancelled };
};

export const markEverythingRead = async (
  c: NotificationsContext,
): Promise<{ items: number; members: number }> => {
  let items = 0;
  let members = 0;

  for (;;) {
    const targets = await c
      .get("db")
      .selectDistinct({ userId: core_notifications.userId })
      .from(core_notifications)
      .where(UNREAD_SQL)
      .limit(USERS_PER_BATCH);
    if (targets.length === 0) break;

    const userIds = targets.map(row => row.userId);
    const batch = await c.get("db").transaction(async tx => {
      await lockUserStates(tx, userIds);
      const marked = await tx
        .update(core_notifications)
        .set({
          readAt: new Date(),
          readSeq: sql`${core_notifications.activitySeq}`,
        })
        .where(and(UNREAD_SQL, inArray(core_notifications.userId, userIds)))
        .returning({ userId: core_notifications.userId });

      const deltas = new Map<number, number>();
      for (const row of marked)
        deltas.set(row.userId, (deltas.get(row.userId) ?? 0) - 1);

      return {
        count: marked.length,
        updates: await applyUnreadDeltas(tx, deltas, "read_all"),
      };
    });

    sendNotificationStates(c, batch.updates);
    items += batch.count;
    members += batch.updates.length;
    if (batch.count === 0) break;
  }

  await expireNotificationOverviewTotals(c);
  await c.get("events").emit(notificationsReadAllEvent, { items, members });

  return { items, members };
};

export const deleteAllNotifications = async (
  c: NotificationsContext,
): Promise<{ events: number; items: number }> => {
  const items = await removeNotificationItems(c, { where: sql`true` });
  // Finds the events that the deletion above left without notifications.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const events = await deleteUnreferencedEvents(c.get("db"));
  await expireNotificationOverviewTotals(c);

  await c.get("events").emit(notificationsDeletedAllEvent, { items });

  return { events, items };
};

export const resetMemberNotificationPreferences = async (
  c: NotificationsContext,
): Promise<{ members: number }> => {
  const rows = await c
    .get("db")
    .update(core_notification_user_state)
    .set({
      preferences: sql`'{}'::jsonb`,
      updatedAt: new Date(),
    })
    .where(sql`${core_notification_user_state.preferences} <> '{}'::jsonb`)
    .returning({ userId: core_notification_user_state.userId });

  await expireNotificationOverviewTotals(c);
  await c
    .get("events")
    .emit(notificationsPreferencesResetEvent, { members: rows.length });

  return { members: rows.length };
};
