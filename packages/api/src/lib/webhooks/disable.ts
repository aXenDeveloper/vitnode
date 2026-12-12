import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import { core_webhook_deliveries, core_webhooks } from "@/database/webhooks";
import { webhookDisabledEvent } from "@/events/webhooks";
import { writeAuditLog } from "@/lib/audit/write";

import type { WebhookDisabledReason } from "./const";

import { notifyWebhookDisabled } from "./notification";
import { forgetWebhookSubscriptions } from "./subscriptions";
import { webhookUrlHost } from "./url";

/**
 * Turns an endpoint off on core's own decision (`410 Gone`, or repeated
 * failures): fails its pending deliveries, records it in the Activity Logs,
 * emits `webhook.disabled` and notifies the admins who manage webhooks. Does
 * nothing for an endpoint that is already off. Server-only.
 */
export const disableWebhook = async (
  c: Context,
  webhookId: number,
  reason: WebhookDisabledReason,
): Promise<void> => {
  const now = new Date();
  const [webhook] = await c
    .get("db")
    .update(core_webhooks)
    .set({ disabledReason: reason, enabled: false })
    .where(
      and(eq(core_webhooks.id, webhookId), eq(core_webhooks.enabled, true)),
    )
    .returning({ name: core_webhooks.name, url: core_webhooks.url });
  if (!webhook) return;

  await c
    .get("db")
    .update(core_webhook_deliveries)
    .set({ completedAt: now, error: "endpoint_disabled", status: "failed" })
    .where(
      and(
        eq(core_webhook_deliveries.webhookId, webhookId),
        eq(core_webhook_deliveries.status, "pending"),
      ),
    );
  await forgetWebhookSubscriptions(c);
  await writeAuditLog(c, {
    action: "webhook.disabled",
    metadata: { host: webhookUrlHost(webhook.url), reason },
    target: { id: webhookId, label: webhook.name, type: "webhook" },
  });
  await c.get("events").emit(webhookDisabledEvent, { reason, webhookId });
  await notifyWebhookDisabled(c, { name: webhook.name, reason, webhookId });
};
