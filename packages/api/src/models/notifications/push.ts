import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import type { VapidKeys } from "@/lib/push/vapid";

import { core_push_subscriptions } from "@/database/push-subscriptions";
import { core_sessions_known_devices } from "@/database/sessions";
import {
  notificationsPushSubscribedEvent,
  notificationsPushUnsubscribedEvent,
} from "@/events/notifications";
import { parseUserAgent } from "@/lib/api/parse-user-agent";
import { generateVapidKeys, importVapidKeys } from "@/lib/push/vapid";
import { ensureServerSecret } from "@/lib/server-secret";
import { createSettledMemo } from "@/lib/settled-memo";
import { notificationsPushTask } from "@/modules/notifications/tasks/notifications.task";

import type { NotificationsContext, NotificationsDb } from "./shared";

/** A member keeps push on at most this many browsers; the oldest is dropped. */
export const PUSH_SUBSCRIPTIONS_PER_MEMBER = 10;

/** The `core_secrets` row generated VAPID keys live in. */
export const VAPID_SECRET_NAME = "web_push_vapid";

const zodStoredVapidKeys = z.object({
  privateKey: z.string(),
  publicKey: z.string(),
});

const vapidKeys = createSettledMemo<VapidKeys>();

/**
 * The VAPID key pair: `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, or one
 * generated on first use and stored in `core_secrets`. Memoised for the
 * process. Changing the keys invalidates every subscription, so nothing
 * rotates them.
 *
 * @throws When only one of the two variables is set, or the keys are invalid.
 */
export const loadVapidKeys = async (
  c: NotificationsContext,
): Promise<VapidKeys> =>
  await vapidKeys.get(async () => {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    if (publicKey || privateKey) {
      if (!publicKey || !privateKey) {
        throw new Error(
          "[VitNode] Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither to let VitNode generate them.",
        );
      }

      return await importVapidKeys({ privateKey, publicKey });
    }

    const stored = await ensureServerSecret(
      c.get("db"),
      VAPID_SECRET_NAME,
      async () => JSON.stringify(await generateVapidKeys()),
    );

    return await importVapidKeys(zodStoredVapidKeys.parse(JSON.parse(stored)));
  });

export interface SavePushSubscriptionArgs {
  deviceId: number;
  endpoint: string;
  keys: { auth: string; p256dh: string };
  userId: number;
}

/**
 * Stores this browser's subscription for the member, bound to the device:
 * upserted by endpoint (a browser that switched accounts moves to the new
 * member), replacing an older subscription of the same member on the same
 * device, and keeping only the newest {@link PUSH_SUBSCRIPTIONS_PER_MEMBER}.
 */
export const savePushSubscription = async (
  c: NotificationsContext,
  { deviceId, endpoint, keys, userId }: SavePushSubscriptionArgs,
): Promise<{ id: number }> => {
  const { id, removed } = await c.get("db").transaction(async tx => {
    const [saved] = await tx
      .insert(core_push_subscriptions)
      .values({
        auth: keys.auth,
        deviceId,
        endpoint,
        p256dh: keys.p256dh,
        userId,
      })
      .onConflictDoUpdate({
        set: {
          auth: keys.auth,
          consecutiveFailures: 0,
          createdAt: new Date(),
          deviceId,
          p256dh: keys.p256dh,
          userId,
        },
        target: core_push_subscriptions.endpoint,
      })
      .returning({ id: core_push_subscriptions.id });

    const replaced = await tx
      .delete(core_push_subscriptions)
      .where(
        and(
          eq(core_push_subscriptions.userId, userId),
          eq(core_push_subscriptions.deviceId, deviceId),
          ne(core_push_subscriptions.id, saved.id),
        ),
      )
      .returning({ id: core_push_subscriptions.id });

    const overLimit = await tx
      .select({ id: core_push_subscriptions.id })
      .from(core_push_subscriptions)
      .where(eq(core_push_subscriptions.userId, userId))
      .orderBy(
        desc(core_push_subscriptions.createdAt),
        desc(core_push_subscriptions.id),
      )
      .offset(PUSH_SUBSCRIPTIONS_PER_MEMBER);
    if (overLimit.length > 0) {
      await tx.delete(core_push_subscriptions).where(
        inArray(
          core_push_subscriptions.id,
          overLimit.map(row => row.id),
        ),
      );
    }

    return { id: saved.id, removed: [...replaced, ...overLimit] };
  });

  const events = c.get("events");
  for (const row of removed) {
    await events.emit(notificationsPushUnsubscribedEvent, {
      subscriptionId: row.id,
      userId,
    });
  }
  await events.emit(notificationsPushSubscribedEvent, {
    subscriptionId: id,
    userId,
  });

  return { id };
};

/**
 * Deletes subscriptions by id and emits `notifications.push_unsubscribed` for
 * each. With `userId`, only that member's rows go - for member requests.
 */
export const deletePushSubscriptions = async (
  c: NotificationsContext,
  { ids, userId }: { ids: number[]; userId?: number },
): Promise<number> => {
  if (ids.length === 0) return 0;
  const where = and(
    inArray(core_push_subscriptions.id, ids),
    userId === undefined
      ? undefined
      : eq(core_push_subscriptions.userId, userId),
  );

  const removed = await c
    .get("db")
    .delete(core_push_subscriptions)
    .where(where)
    .returning({
      id: core_push_subscriptions.id,
      userId: core_push_subscriptions.userId,
    });

  for (const row of removed) {
    await c.get("events").emit(notificationsPushUnsubscribedEvent, {
      subscriptionId: row.id,
      userId: row.userId,
    });
  }

  return removed.length;
};

/** One browser with push, for the member's settings list. */
export interface PushSubscriptionView {
  browser: string;
  createdAt: Date;
  /** Subscribed from the browser making the request. */
  current: boolean;
  deviceType: "desktop" | "mobile" | "tablet";
  id: number;
  lastSuccessAt: Date | null;
  os: string;
}

/** The member's browsers with push, newest first. Endpoints never leave the server. */
export const listPushSubscriptions = async (
  c: NotificationsContext,
  {
    currentDeviceId,
    userId,
  }: { currentDeviceId: null | number; userId: number },
): Promise<PushSubscriptionView[]> => {
  const rows = await c
    .get("db")
    .select({
      createdAt: core_push_subscriptions.createdAt,
      deviceId: core_push_subscriptions.deviceId,
      id: core_push_subscriptions.id,
      lastSuccessAt: core_push_subscriptions.lastSuccessAt,
      userAgent: core_sessions_known_devices.userAgent,
    })
    .from(core_push_subscriptions)
    .innerJoin(
      core_sessions_known_devices,
      eq(core_sessions_known_devices.id, core_push_subscriptions.deviceId),
    )
    .where(eq(core_push_subscriptions.userId, userId))
    .orderBy(
      desc(core_push_subscriptions.createdAt),
      desc(core_push_subscriptions.id),
    );

  return rows.map(({ deviceId, userAgent, ...row }) => ({
    ...row,
    ...parseUserAgent(userAgent),
    current: deviceId === currentDeviceId,
  }));
};

/** How many browsers the member gets push on. */
export const countPushSubscriptions = async (
  db: NotificationsDb,
  userId: number,
): Promise<number> => {
  const [row] = await db
    .select({ value: count() })
    .from(core_push_subscriptions)
    .where(eq(core_push_subscriptions.userId, userId));

  return row?.value ?? 0;
};

/** Those of `userIds` with at least one push subscription. */
export const withPushSubscriptions = async (
  db: NotificationsDb,
  userIds: number[],
): Promise<Set<number>> => {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ userId: core_push_subscriptions.userId })
    .from(core_push_subscriptions)
    .where(inArray(core_push_subscriptions.userId, userIds));

  return new Set(rows.map(row => row.userId));
};

/** Queues the push of one event to these members, in the fan-out transaction. */
export const queueNotificationPush = async (
  c: NotificationsContext,
  tx: NotificationsDb,
  { eventId, userIds }: { eventId: number; userIds: number[] },
): Promise<void> => {
  if (userIds.length === 0) return;
  await c
    .get("queue")
    .dispatch(notificationsPushTask, { eventId, userIds }, { priority: 5, tx });
};
