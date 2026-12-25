import type {
  PaymentCheckoutState,
  PaymentProviderApiPlugin,
} from "@vitnode/api/lib/payments/provider";

import {
  PaymentProviderError,
  PaymentWebhookVerificationError,
} from "@vitnode/api/lib/payments/errors";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const SIGNATURE_HEADER = "x-local-payments-signature";

interface LocalCheckout extends PaymentCheckoutState {
  cancelUrl: string;
  description: string;
  successUrl: string;
  url: string;
}

/** A signed webhook, for whoever delivers it to the site. */
export interface LocalWebhook {
  body: string;
  headers: Record<string, string>;
}

/**
 * A payment provider that lives inside the site: checkouts are kept in
 * memory, their hosted page is `checkouts.ts`, and it calls nobody. Webhooks
 * are handed out instead of sent, so a journey decides when one arrives, and
 * how often.
 */
const createLocalPayments = (id: string) => {
  // Only this process signs and verifies.
  const secret = randomBytes(32);
  const checkouts = new Map<string, LocalCheckout>();

  const find = (checkoutId: string): LocalCheckout => {
    const checkout = checkouts.get(checkoutId);
    if (!checkout) {
      throw new PaymentProviderError({
        code: "checkout_not_found",
        kind: "rejected",
        message: "There is no such checkout.",
      });
    }

    return checkout;
  };
  const stateOf = ({
    amount,
    checkoutId,
    currency,
    expiresAt,
    paymentId,
    providerStatus,
    status,
    url,
  }: LocalCheckout) => ({
    amount,
    checkoutId,
    currency,
    expiresAt,
    livemode: false,
    paymentId,
    providerStatus,
    status,
    url,
  });
  const close = (checkoutId: string, status: "expired" | "succeeded") => {
    const checkout = find(checkoutId);
    if (checkout.status === "pending") {
      checkout.status = status;
      checkout.providerStatus = status;
    }

    return checkout;
  };
  const signatureOf = (body: string) =>
    createHmac("sha256", secret).update(body).digest("hex");

  const provider: PaymentProviderApiPlugin = {
    id,
    name: "Local payments",
    type: "local",

    createCheckout: async args => {
      // The same key names the same checkout, however often it is asked for.
      const checkoutId = createHash("sha256")
        .update(args.idempotencyKey)
        .digest("hex")
        .slice(0, 24);
      const checkout: LocalCheckout = checkouts.get(checkoutId) ?? {
        amount: args.amount,
        cancelUrl: args.cancelUrl,
        checkoutId,
        currency: args.currency,
        description: args.description,
        expiresAt: args.expiresAt,
        paymentId: args.paymentId,
        providerStatus: "open",
        status: "pending",
        successUrl: args.successUrl,
        url: new URL(
          `/api/local-payments/checkouts/${checkoutId}`,
          args.successUrl,
        ).href,
      };
      checkouts.set(checkoutId, checkout);

      return await Promise.resolve(stateOf(checkout));
    },

    expireCheckout: async checkoutId =>
      await Promise.resolve(stateOf(close(checkoutId, "expired"))),

    retrieveCheckout: async checkoutId =>
      await Promise.resolve(stateOf(find(checkoutId))),

    verifyWebhook: async ({ body, headers }) => {
      const text = new TextDecoder().decode(body);
      const expected = Buffer.from(signatureOf(text));
      const received = Buffer.from(headers.get(SIGNATURE_HEADER) ?? "");
      if (
        expected.length !== received.length ||
        !timingSafeEqual(expected, received)
      ) {
        throw new PaymentWebhookVerificationError("The signature is wrong.");
      }
      const { checkout, eventId } = JSON.parse(text) as {
        checkout: PaymentCheckoutState & { expiresAt: string };
        eventId: string;
      };

      return await Promise.resolve({
        checkout: { ...checkout, expiresAt: new Date(checkout.expiresAt) },
        eventId,
        kind: "checkout",
        type: `checkout.${checkout.status}`,
      });
    },
  };

  return {
    close,
    find,
    provider,
    /** The webhook about a checkout as it is now. Asking again repeats it. */
    webhookOf: (checkoutId: string): LocalWebhook => {
      const checkout = stateOf(find(checkoutId));
      const body = JSON.stringify({
        checkout,
        eventId: `${checkoutId}:${checkout.status}`,
      });

      return {
        body,
        headers: {
          "content-type": "application/json",
          [SIGNATURE_HEADER]: signatureOf(body),
        },
      };
    },
  };
};

export const localPayments = createLocalPayments("local");
