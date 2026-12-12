import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { runWebhookDelivery } from "@/lib/webhooks/deliver";

/**
 * Makes the next attempt at one webhook delivery. Retries follow the
 * delivery's own schedule (`QueueDeferError`), so the queue's `maxAttempts`
 * only covers unexpected errors, like a database outage.
 */
export const webhookDeliverTask = buildQueueTask({
  name: "webhooks-deliver",
  description: "Send one signed event to an outgoing webhook endpoint.",
  payload: z.object({ deliveryId: z.uuid() }),
  maxAttempts: 3,
  leaseSeconds: 120,
  handler: async (c, { deliveryId }) => {
    await runWebhookDelivery(c, deliveryId);
  },
});
