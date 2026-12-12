import type { Context } from "hono";

import { eq, sql } from "drizzle-orm";

import { core_webhook_deliveries, core_webhooks } from "@/database/webhooks";
import { QueueDeferError } from "@/lib/queue";

import type { WebhookDisabledReason, WebhookError } from "./const";
import type { WebhookAttemptResult } from "./request";

import { WEBHOOK_LIMITS, WEBHOOK_RETRY_DELAYS_SECONDS } from "./const";
import { disableWebhook } from "./disable";
import { sendWebhookRequest } from "./request";
import { openWebhookSecrets } from "./secret";

// Retrying cannot fix these: the endpoint has to be edited first.
const PERMANENT_ERRORS: ReadonlySet<WebhookError> = new Set([
  "insecure_protocol",
  "invalid_url",
  "secret_unreadable",
]);

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RunWebhookDeliveryOptions {
  /** Sends to a disabled endpoint anyway - for the AdminCP test ping. */
  ignoreDisabled?: boolean;
  /**
   * `false` for a test ping: one attempt, and the endpoint's health (failure
   * count, auto-disable) is left alone.
   */
  tracked?: boolean;
}

/** What {@link runWebhookDelivery} did, for the test route. */
export type WebhookDeliveryOutcome =
  | null
  | (WebhookAttemptResult & { status: "failed" | "pending" | "success" });

/**
 * Makes one attempt at a pending delivery and records it. On success the
 * endpoint's failure streak resets. A failure counts against the endpoint:
 * `410 Gone` turns it off at once, and so does reaching
 * `WEBHOOK_LIMITS.failuresToDisable` or `failingDaysToDisable`. Otherwise the
 * attempt is retried on `WEBHOOK_RETRY_DELAYS_SECONDS` by throwing
 * `QueueDeferError` from the queue task. Server-only.
 */
export const runWebhookDelivery = async (
  c: Context,
  deliveryId: string,
  { ignoreDisabled = false, tracked = true }: RunWebhookDeliveryOptions = {},
): Promise<WebhookDeliveryOutcome> => {
  const db = c.get("db");
  const [row] = await db
    .select({ delivery: core_webhook_deliveries, webhook: core_webhooks })
    .from(core_webhook_deliveries)
    .innerJoin(
      core_webhooks,
      eq(core_webhooks.id, core_webhook_deliveries.webhookId),
    )
    .where(eq(core_webhook_deliveries.id, deliveryId))
    .limit(1);
  if (row?.delivery.status !== "pending") return null;
  const { delivery, webhook } = row;
  const now = new Date();

  if (!webhook.enabled && !ignoreDisabled) {
    await db
      .update(core_webhook_deliveries)
      .set({ completedAt: now, error: "endpoint_disabled", status: "failed" })
      .where(eq(core_webhook_deliveries.id, deliveryId));

    return {
      durationMs: 0,
      error: "endpoint_disabled",
      responseBody: null,
      responseStatus: null,
      status: "failed",
    };
  }

  const secrets = await openWebhookSecrets(c, webhook, now);
  const result: WebhookAttemptResult = secrets
    ? await sendWebhookRequest({
        body: delivery.body,
        id: delivery.id,
        now,
        secrets,
        url: webhook.url,
      })
    : {
        durationMs: 0,
        error: "secret_unreadable",
        responseBody: null,
        responseStatus: null,
      };
  const attempts = delivery.attempts + 1;
  const attempt = {
    attempts,
    durationMs: result.durationMs,
    error: result.error,
    lastAttemptAt: now,
    responseBody: result.responseBody,
    responseStatus: result.responseStatus,
  };

  if (result.error === null) {
    await db
      .update(core_webhook_deliveries)
      .set({ ...attempt, completedAt: now, status: "success" })
      .where(eq(core_webhook_deliveries.id, deliveryId));
    if (tracked) {
      await db
        .update(core_webhooks)
        .set({ consecutiveFailures: 0, failingSince: null, lastSuccessAt: now })
        .where(eq(core_webhooks.id, webhook.id));
    }

    return { ...result, status: "success" };
  }

  let disableReason: null | WebhookDisabledReason = null;
  if (tracked) {
    const [health] = await db
      .update(core_webhooks)
      .set({
        consecutiveFailures: sql`${core_webhooks.consecutiveFailures} + 1`,
        failingSince: sql`coalesce(${core_webhooks.failingSince}, ${now.toISOString()}::timestamp)`,
      })
      .where(eq(core_webhooks.id, webhook.id))
      .returning({
        consecutiveFailures: core_webhooks.consecutiveFailures,
        failingSince: core_webhooks.failingSince,
      });
    if (result.responseStatus === 410) {
      disableReason = "gone";
    } else if (
      health &&
      (health.consecutiveFailures >= WEBHOOK_LIMITS.failuresToDisable ||
        (health.failingSince !== null &&
          now.getTime() - health.failingSince.getTime() >=
            WEBHOOK_LIMITS.failingDaysToDisable * DAY_MS))
    ) {
      disableReason = "failing";
    }
  }

  const final =
    !tracked ||
    disableReason !== null ||
    attempts >= WEBHOOK_LIMITS.maxAttempts ||
    PERMANENT_ERRORS.has(result.error);
  await db
    .update(core_webhook_deliveries)
    .set({
      ...attempt,
      completedAt: final ? now : null,
      status: final ? "failed" : "pending",
    })
    .where(eq(core_webhook_deliveries.id, deliveryId));
  if (disableReason) await disableWebhook(c, webhook.id, disableReason);
  if (final) return { ...result, status: "failed" };

  const delaySeconds =
    WEBHOOK_RETRY_DELAYS_SECONDS[attempts - 1] ??
    WEBHOOK_RETRY_DELAYS_SECONDS[WEBHOOK_RETRY_DELAYS_SECONDS.length - 1];
  // Deferring does not use up a queue attempt: the schedule above is the
  // retry policy, and the delivery row counts the attempts.
  throw new QueueDeferError(
    new Date(now.getTime() + delaySeconds * 1000),
    `Webhook delivery ${deliveryId} failed (${result.error}); attempt ${String(attempts + 1)} is scheduled.`,
  );
};
