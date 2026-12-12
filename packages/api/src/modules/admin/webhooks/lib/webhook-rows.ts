import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { WebhookUrlError } from "@/lib/webhooks/const";

import { core_webhooks } from "@/database/webhooks";
import {
  listWebhookEvents,
  unknownWebhookEvents,
} from "@/lib/webhooks/catalog";
import { checkWebhookUrl } from "@/lib/webhooks/url";

import type { WebhookBodyInput } from "../webhooks.schema";

export type WebhookRow = typeof core_webhooks.$inferSelect;

/** A stored endpoint as the AdminCP reads it - never its secrets. */
export const toAdminWebhook = (row: WebhookRow) => ({
  consecutiveFailures: row.consecutiveFailures,
  createdAt: row.createdAt,
  disabledReason: row.disabledReason,
  enabled: row.enabled,
  events: row.events,
  failingSince: row.failingSince,
  id: row.id,
  includePersonalData: row.includePersonalData,
  lastSuccessAt: row.lastSuccessAt,
  name: row.name,
  previousSecretExpiresAt:
    row.previousSecret &&
    row.previousSecretExpiresAt &&
    row.previousSecretExpiresAt > new Date()
      ? row.previousSecretExpiresAt
      : null,
  url: row.url,
});

export const findWebhookRow = async (
  c: Context,
  id: number,
): Promise<undefined | WebhookRow> => {
  const [row] = await c
    .get("db")
    .select()
    .from(core_webhooks)
    .where(eq(core_webhooks.id, id))
    .limit(1);

  return row;
};

/** The webhook events of the running API, as the picker and the save check see them. */
export const webhookEventCatalog = (c: Context) =>
  listWebhookEvents({
    contentTypes: c.get("core").contentTypes,
    definitions: c.get("core").events.definitions,
  });

/**
 * Why a create or update body cannot be saved: a URL that may not be called,
 * or an event no plugin offers to webhooks. `null` when it can.
 */
export const validateWebhookBody = async (
  c: Context,
  body: Pick<WebhookBodyInput, "events" | "url">,
): Promise<"unknown_event" | null | WebhookUrlError> => {
  if (unknownWebhookEvents(body.events, webhookEventCatalog(c)).length > 0) {
    return "unknown_event";
  }

  return await checkWebhookUrl(body.url);
};
