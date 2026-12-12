import type { Context } from "hono";

import type { core_webhooks } from "@/database/webhooks";

import { openSecret, sealSecret } from "@/lib/crypto/secret-box";

/** The purpose an endpoint's secrets are sealed under, so a sealed value only opens for its own endpoint. */
const purposeOf = (webhookId: number): string => `webhook:${String(webhookId)}`;

/** Seals a `whsec_...` secret for storage in `core_webhooks`. Server-only. */
export const sealWebhookSecret = async (
  c: Context,
  webhookId: number,
  secret: string,
): Promise<string> => await sealSecret(c, purposeOf(webhookId), secret);

/**
 * The secrets an endpoint's requests are signed with: the current one, plus
 * the previous one while a rotation overlaps. `null` when a sealed value does
 * not open (tampered with, or the `secret_box_v1` key was lost). Server-only.
 */
export const openWebhookSecrets = async (
  c: Context,
  webhook: Pick<
    typeof core_webhooks.$inferSelect,
    "id" | "previousSecret" | "previousSecretExpiresAt" | "secret"
  >,
  now: Date = new Date(),
): Promise<null | string[]> => {
  const purpose = purposeOf(webhook.id);
  try {
    const secrets = [await openSecret(c, purpose, webhook.secret)];
    if (
      webhook.previousSecret &&
      webhook.previousSecretExpiresAt &&
      webhook.previousSecretExpiresAt > now
    ) {
      secrets.push(await openSecret(c, purpose, webhook.previousSecret));
    }

    return secrets;
  } catch {
    return null;
  }
};
