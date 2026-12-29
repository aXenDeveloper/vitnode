import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import {
  siteCookieConsentForgottenEvent,
  siteCookieConsentRecordedEvent,
} from "@/events/site";
import {
  zodCookieConsentChoice,
  zodCookieConsentDecision,
} from "@/lib/cookie-consent";
import {
  cookieConsentDecisionView,
  forgetCookieConsent,
  readTrustedCookieConsent,
  recordCookieConsentChoice,
} from "@/lib/cookie-consent.server";

/** Answers that depend on this browser's cookie: never stored anywhere. */
const PRIVATE = "private, no-store";

const zodStalePolicy = z.object({
  code: z.literal("STALE_POLICY"),
  /** The current policy version: reload the config and ask again. */
  version: z.string(),
});

export const showCookieConsentRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "This browser's cookie decision as the server trusts it: the signature, expiry, current policy and the newest stored record are all checked. Private: answered with `Cache-Control: private, no-store` and never tied to the member session.",
    path: "/consent",
    responses: {
      200: {
        content: { "application/json": { schema: zodCookieConsentDecision } },
        description: "This browser's decision",
      },
    },
  },
  handler: async c => {
    const trusted = await readTrustedCookieConsent(c);
    c.header("cache-control", PRIVATE);

    return c.json(
      cookieConsentDecisionView(trusted, trusted.config.version),
      200,
    );
  },
});

export const updateCookieConsentRoute = buildRoute({
  allowWhenOffline: true,
  // Anyone must be able to refuse, including a member who has not accepted
  // new Terms or set up two-factor sign-in yet.
  termsAcceptance: "exempt",
  mfaEnrollment: "exempt",
  route: {
    method: "put",
    description:
      "Save, change or withdraw this browser's cookie choice: `accept_all`, `reject_optional`, `save` (with `purposes`) or `withdraw`. Records a pseudonymous revision (no member, IP address or URL) and sets the signed `vitnode_consent` cookie. A choice made against an older policy version is refused with `409`. Same-origin only (CSRF check), rate limited as a write, `Cache-Control: private, no-store`.",
    path: "/consent",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodCookieConsentChoice } },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodCookieConsentDecision } },
        description: "Saved",
      },
      409: {
        content: { "application/json": { schema: zodStalePolicy } },
        description: "The policy changed since the visitor saw it",
      },
    },
  },
  handler: async c => {
    const choice = c.req.valid("json");
    c.header("cache-control", PRIVATE);
    const result = await recordCookieConsentChoice(c, choice);
    if (result.status === "refused") {
      throw new HTTPException(409, {
        res: Response.json(
          { code: "STALE_POLICY", version: result.error.version },
          { status: 409, headers: { "cache-control": PRIVATE } },
        ),
      });
    }

    await c.get("events").emit(siteCookieConsentRecordedEvent, {
      action: choice.action,
      granted: [...result.resolved.granted],
      policyVersion: result.version,
      source: choice.source,
    });

    return c.json(
      cookieConsentDecisionView(result.resolved, result.version),
      200,
    );
  },
});

export const forgetCookieConsentRoute = buildRoute({
  allowWhenOffline: true,
  termsAcceptance: "exempt",
  mfaEnrollment: "exempt",
  route: {
    method: "delete",
    description:
      "Forget this browser's cookie choice: deletes every stored record of its receipt and clears the cookie, so the visitor is asked again and nothing optional runs meanwhile.",
    path: "/consent",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ deleted: z.number().int() }),
          },
        },
        description: "Forgotten",
      },
    },
  },
  handler: async c => {
    c.header("cache-control", PRIVATE);
    const deleted = await forgetCookieConsent(c);
    await c
      .get("events")
      .emit(siteCookieConsentForgottenEvent, { records: deleted });

    return c.json({ deleted }, 200);
  },
});
