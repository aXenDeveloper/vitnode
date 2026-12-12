import { z } from "@hono/zod-openapi";

import {
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DISABLED_REASONS,
  WEBHOOK_ERRORS,
  WEBHOOK_LIMITS,
  WEBHOOK_URL_ERRORS,
} from "@/lib/webhooks/const";

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

export const errorSchema = z.object({ error: z.string() });

export const idParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

export const deliveryIdParams = z.object({ id: z.uuid() });

export const webhookBody = z.object({
  enabled: z.boolean(),
  /** Event names, or `"<pluginId>:*"` for all of a plugin's webhook events. */
  events: z
    .array(z.string().min(1).max(200))
    .min(1)
    .max(WEBHOOK_LIMITS.maxEvents),
  includePersonalData: z.boolean(),
  name: z.string().trim().min(1).max(WEBHOOK_LIMITS.nameMaxLength),
  url: z.string().trim().min(1).max(WEBHOOK_LIMITS.urlMaxLength),
});

export type WebhookBodyInput = z.infer<typeof webhookBody>;

export const adminWebhookSchema = z.object({
  consecutiveFailures: z.number().int(),
  createdAt: z.date(),
  disabledReason: z.enum(WEBHOOK_DISABLED_REASONS).nullable(),
  enabled: z.boolean(),
  events: z.array(z.string()),
  failingSince: z.date().nullable(),
  id: z.number().int(),
  includePersonalData: z.boolean(),
  lastSuccessAt: z.date().nullable(),
  name: z.string(),
  /** Until when the secret before the last rotation still signs requests. */
  previousSecretExpiresAt: z.date().nullable(),
  url: z.string(),
});

export const webhookEventSchema = z.object({
  contentType: z.object({ action: z.string(), id: z.string() }).nullable(),
  description: z.string(),
  name: z.string(),
  personalFields: z.array(z.string()),
});

export const webhookEventGroupSchema = z.object({
  events: z.array(webhookEventSchema),
  pluginId: z.string(),
});

/** Shown once, when an endpoint is created or its secret rotated. */
export const webhookSecretSchema = z.object({
  id: z.number().int(),
  secret: z.string(),
});

export const webhookUrlErrorSchema = z.object({
  error: z.enum([...WEBHOOK_URL_ERRORS, "unknown_event"]),
});

export const adminWebhookDeliverySchema = z.object({
  attempts: z.number().int(),
  /** The exact JSON text that was signed and sent. */
  body: z.string(),
  completedAt: z.date().nullable(),
  createdAt: z.date(),
  durationMs: z.number().int().nullable(),
  error: z.enum(WEBHOOK_ERRORS).nullable(),
  eventId: z.string(),
  eventName: z.string(),
  id: z.string(),
  lastAttemptAt: z.date().nullable(),
  responseBody: z.string().nullable(),
  responseStatus: z.number().int().nullable(),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES),
});

export const deliveriesQuery = z.object({
  /** The `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional(),
});
