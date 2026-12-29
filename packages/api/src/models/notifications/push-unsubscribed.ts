import type { Context } from "hono";

import { notificationsPushUnsubscribedEvent } from "@/events/notifications";

/** Emits `notifications.push_unsubscribed` for each deleted subscription. */
export const emitPushUnsubscribed = async (
  c: Context,
  subscriptions: { id: number; userId: number }[],
): Promise<void> => {
  await Promise.all(
    subscriptions.map(
      async ({ id, userId }) =>
        await c.get("events").emit(notificationsPushUnsubscribedEvent, {
          subscriptionId: id,
          userId,
        }),
    ),
  );
};
