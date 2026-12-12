import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { getQueueBackoffDate } from "@/lib/api/get-queue-backoff-date";
import {
  QUEUE_NOTIFICATIONS_CLEANUP,
  QUEUE_NOTIFICATIONS_EMAIL,
  QUEUE_NOTIFICATIONS_FANOUT,
  QUEUE_NOTIFICATIONS_PUSH,
} from "@/models/notifications/shared";

const PUSH_MAX_ATTEMPTS = 3;

export const notificationsFanoutTask = buildQueueTask({
  name: QUEUE_NOTIFICATIONS_FANOUT,
  payload: z.object({ eventId: z.number().int().positive() }),
  description:
    "Deliver a notification event to its recipients in bounded batches.",
  maxAttempts: 10,
  handler: async (c, { eventId }): Promise<void> => {
    const { processNotificationEvent } =
      await import("../../../models/notifications/fanout");
    const result = await processNotificationEvent(c, eventId);

    if (!result.done) {
      await c
        .get("queue")
        .dispatch(notificationsFanoutTask, { eventId }, { priority: 10 });
    }
  },
});

export const notificationsEmailTask = buildQueueTask({
  name: QUEUE_NOTIFICATIONS_EMAIL,
  payload: z.object({}),
  description: "Send due notification emails and digests.",
  maxAttempts: 5,
  handler: async c => {
    const { drainNotificationEmails } =
      await import("../../../models/notifications/email");
    await drainNotificationEmails(c);
  },
});

export const notificationsCleanupTask = buildQueueTask({
  name: QUEUE_NOTIFICATIONS_CLEANUP,
  payload: z.object({}),
  description: "Remove notifications older than the retention period.",
  maxAttempts: 3,
  handler: async c => {
    const { runNotificationCleanup } =
      await import("../../../models/notifications/maintenance");
    await runNotificationCleanup(c);
  },
});

export const notificationsPushTask = buildQueueTask({
  name: QUEUE_NOTIFICATIONS_PUSH,
  payload: z.object({
    /** 1 for the first send; later attempts carry only the failed subscriptions. */
    attempt: z.number().int().min(1).max(PUSH_MAX_ATTEMPTS).optional(),
    eventId: z.number().int().positive(),
    subscriptionIds: z.array(z.number().int().positive()).max(5000).optional(),
    userIds: z.array(z.number().int().positive()).max(5000).optional(),
  }),
  description:
    "Send a notification event as web push to the recipients' browsers.",
  maxAttempts: 3,
  handler: async (c, { attempt = 1, eventId, subscriptionIds, userIds }) => {
    const { sendNotificationPush } =
      await import("../../../models/notifications/push-delivery");
    const retry = await sendNotificationPush(c, {
      eventId,
      target: subscriptionIds
        ? { subscriptionIds }
        : { userIds: userIds ?? [] },
    });

    if (retry.length > 0 && attempt < PUSH_MAX_ATTEMPTS) {
      await c
        .get("queue")
        .dispatch(
          notificationsPushTask,
          { attempt: attempt + 1, eventId, subscriptionIds: retry },
          { availableAt: getQueueBackoffDate(attempt) },
        );
    }
  },
});
