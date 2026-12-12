import type { WebhookError } from "./const";

import { WEBHOOK_LIMITS } from "./const";
import { signWebhookPayload } from "./signature";
import { checkWebhookUrl } from "./url";

/** What one attempt produced, as the delivery log stores it. */
export interface WebhookAttemptResult {
  durationMs: number;
  /** `null` when the endpoint answered 2xx. */
  error: null | WebhookError;
  /** The first 1 KB of the response, when there was one. */
  responseBody: null | string;
  responseStatus: null | number;
}

export interface SendWebhookRequestArgs {
  /** The exact JSON text to sign and send. */
  body: string;
  /** The delivery id, sent as `webhook-id`. */
  id: string;
  now?: Date;
  /** `whsec_...` secrets; each adds one signature (two while a rotation overlaps). */
  secrets: readonly string[];
  url: string;
}

const USER_AGENT = "VitNode-Webhooks/2.0";

const decoder = new TextDecoder();

// Reads at most the snippet the log keeps, then lets the rest of the body go.
const readSnippet = async (response: Response): Promise<null | string> => {
  if (!response.body) return null;

  const max = WEBHOOK_LIMITS.responseBodyMaxLength;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // Postgres text cannot hold NUL.
  const text = decoder.decode(bytes).replaceAll("\u0000", "").slice(0, max);

  return text.length > 0 ? text : null;
};

const isTimeout = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === "TimeoutError" || error.name === "AbortError");

/**
 * Sends one signed webhook request, following the Standard Webhooks spec:
 * `webhook-id`, `webhook-timestamp` (this attempt's time) and
 * `webhook-signature` headers. Checks the URL first (no private networks),
 * never follows a redirect, and keeps the start of the response. Never
 * throws. Server-only.
 */
export const sendWebhookRequest = async ({
  body,
  id,
  now = new Date(),
  secrets,
  url,
}: SendWebhookRequestArgs): Promise<WebhookAttemptResult> => {
  const startedAt = Date.now();
  const result = (
    error: null | WebhookError,
    responseStatus: null | number = null,
    responseBody: null | string = null,
  ): WebhookAttemptResult => ({
    durationMs: Date.now() - startedAt,
    error,
    responseBody,
    responseStatus,
  });

  const urlError = await checkWebhookUrl(url);
  if (urlError) return result(urlError);

  const timestamp = Math.floor(now.getTime() / 1000);
  const signatures = await Promise.all(
    secrets.map(
      async secret => await signWebhookPayload({ body, id, secret, timestamp }),
    ),
  );

  try {
    const response = await fetch(url, {
      body,
      headers: {
        "content-type": "application/json",
        "user-agent": USER_AGENT,
        "webhook-id": id,
        "webhook-signature": signatures.join(" "),
        "webhook-timestamp": String(timestamp),
      },
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(WEBHOOK_LIMITS.timeoutSeconds * 1000),
    });
    const snippet = await readSnippet(response).catch(() => null);
    const status = response.status;

    if (status >= 200 && status < 300) return result(null, status, snippet);
    if (response.type === "opaqueredirect" || (status >= 300 && status < 400)) {
      return result("redirect", status || null, snippet);
    }

    return result("http_error", status, snippet);
  } catch (error) {
    return result(isTimeout(error) ? "timeout" : "network");
  }
};
