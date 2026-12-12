import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import { core_webhooks } from "@/database/webhooks";

const subscriptionSchema = z.object({
  events: z.array(z.string()),
  id: z.number().int(),
  includePersonalData: z.boolean(),
});

/** An enabled endpoint, as dispatch matches events against it. */
export type WebhookSubscription = z.infer<typeof subscriptionSchema>;

const subscriptionsCache = defineCacheEntry({
  name: "webhooks.subscriptions",
  version: 1,
  schema: z.array(subscriptionSchema),
  ttlSeconds: 60 * 60,
});

/**
 * The enabled endpoints and the events they picked. Cached for an hour and
 * dropped on every AdminCP change and automatic disable, so an install
 * without webhooks pays one cache read per webhook event. Server-only.
 */
export const getWebhookSubscriptions = async (
  c: Context,
): Promise<WebhookSubscription[]> =>
  await c
    .get("cache")
    .entry(subscriptionsCache)
    .remember(
      async () =>
        await c
          .get("db")
          .select({
            events: core_webhooks.events,
            id: core_webhooks.id,
            includePersonalData: core_webhooks.includePersonalData,
          })
          .from(core_webhooks)
          .where(eq(core_webhooks.enabled, true)),
    );

/** Drops the cached subscriptions; call it after any change to an endpoint. */
export const forgetWebhookSubscriptions = async (c: Context): Promise<void> => {
  await c.get("cache").entry(subscriptionsCache).delete();
};
