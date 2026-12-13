import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";
import { WEBHOOK_DISABLED_REASONS } from "../lib/webhooks/const";

const pluginId = manifest.id;

/** An admin added an outgoing webhook endpoint. Never sent to webhooks. */
export const webhookCreatedEvent = defineEvent({
  pluginId,
  name: "webhook.created",
  payload: z.object({ webhookId: z.number().int() }),
});

/**
 * An admin changed an endpoint: its settings, its secret (`secretRotated`),
 * or turned it back on. Never sent to webhooks.
 */
export const webhookUpdatedEvent = defineEvent({
  pluginId,
  name: "webhook.updated",
  payload: z.object({
    secretRotated: z.boolean(),
    webhookId: z.number().int(),
  }),
});

/** An admin deleted an endpoint and its delivery log. Never sent to webhooks. */
export const webhookDeletedEvent = defineEvent({
  pluginId,
  name: "webhook.deleted",
  payload: z.object({ webhookId: z.number().int() }),
});

/**
 * Core turned an endpoint off: it answered `410 Gone` (`gone`), or kept
 * failing (`failing`). Never sent to webhooks.
 */
export const webhookDisabledEvent = defineEvent({
  pluginId,
  name: "webhook.disabled",
  payload: z.object({
    reason: z.enum(WEBHOOK_DISABLED_REASONS),
    webhookId: z.number().int(),
  }),
});

/** Every `webhook.*` event core defines. */
export const webhookEventDefinitions = [
  webhookCreatedEvent,
  webhookUpdatedEvent,
  webhookDeletedEvent,
  webhookDisabledEvent,
];
