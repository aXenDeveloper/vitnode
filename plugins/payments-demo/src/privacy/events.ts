import { defineCookieConsentEvent } from "@vitnode/api/lib/cookie-consent";
import { z } from "zod";

import { DEMO_ITEM_IDS } from "@/catalog";

/** The visitor pressed Buy. Sent from the browser. */
export const checkoutStartedEvent = defineCookieConsentEvent(
  "checkout.started",
  {
    purpose: "analytics",
    payload: z.object({ itemId: z.enum(DEMO_ITEM_IDS) }),
  },
);

/** The server created a checkout. Sent from the API, after the purchase row exists. */
export const checkoutCreatedEvent = defineCookieConsentEvent(
  "checkout.created",
  {
    purpose: "analytics",
    payload: z.object({ itemId: z.enum(DEMO_ITEM_IDS) }),
  },
);
