/**
 * Limits and shared values of outgoing webhooks. Browser-safe: the AdminCP
 * reads them for its form.
 */
export const WEBHOOK_LIMITS = {
  /** Endpoints per installation. */
  maxWebhooks: 50,
  /** Entries in one endpoint's `events`. */
  maxEvents: 200,
  nameMaxLength: 100,
  urlMaxLength: 2048,
  responseBodyMaxLength: 1024,
  /** Attempts per delivery, the first one included. */
  maxAttempts: 8,
  /** Failed attempts in a row that turn an endpoint off. */
  failuresToDisable: 50,
  /** Days without a successful attempt, while failing, that turn an endpoint off. */
  failingDaysToDisable: 3,
  /** Hours the previous secret keeps signing after a rotation. */
  previousSecretHours: 24,
  /** Days a finished delivery stays in the log. */
  retentionDays: 30,
  /** Seconds one attempt may take, response included. */
  timeoutSeconds: 10,
} as const;

/**
 * Seconds to wait before attempt 2, 3, ... of a delivery: about 27 hours from
 * the first attempt to the last, as the Standard Webhooks guidance suggests.
 * The queue runs once a minute, so the first retries land a little later.
 */
export const WEBHOOK_RETRY_DELAYS_SECONDS = [
  5,
  5 * 60,
  30 * 60,
  2 * 60 * 60,
  5 * 60 * 60,
  10 * 60 * 60,
  10 * 60 * 60,
] as const;

/** `"<pluginId>:*"` in an endpoint's `events` selects every webhook event of that plugin. */
export const WEBHOOK_ALL_EVENTS_SUFFIX = ":*";

/** The event name of the test delivery `POST /admin/webhooks/{id}/test` sends. */
export const WEBHOOK_PING_EVENT = "webhook.ping";

export const WEBHOOK_DELIVERY_STATUSES = [
  "pending",
  "success",
  "failed",
] as const;

export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/** Why an endpoint was turned off automatically: it answered `410 Gone`, or kept failing. */
export const WEBHOOK_DISABLED_REASONS = ["failing", "gone"] as const;

export type WebhookDisabledReason = (typeof WEBHOOK_DISABLED_REASONS)[number];

/**
 * Why an attempt failed, or why a URL was refused when saving. Stable codes:
 * the AdminCP translates them.
 */
export const WEBHOOK_ERRORS = [
  "invalid_url",
  "insecure_protocol",
  "private_address",
  "dns_failed",
  "timeout",
  "network",
  "redirect",
  "http_error",
  "endpoint_disabled",
  "secret_unreadable",
] as const;

export type WebhookError = (typeof WEBHOOK_ERRORS)[number];

/** Errors the URL check returns, at save time and before every attempt. */
export const WEBHOOK_URL_ERRORS = [
  "dns_failed",
  "insecure_protocol",
  "invalid_url",
  "private_address",
] as const satisfies readonly WebhookError[];

export type WebhookUrlError = (typeof WEBHOOK_URL_ERRORS)[number];
