import type { Context } from "hono";

import { z } from "zod";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { buildRoute } from "@/builders";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import {
  ACCOUNT_ON_HOLD_BODY,
  unlessOnHold,
  zodAccountOnHold,
} from "@/lib/account-holds/auth-state";
import { zodSsoAssertion } from "@/lib/shared/sso-assertion";
import { type SSOCallbackOutcome, SSOModel } from "@/models/sso";
import { completeSignIn } from "@/models/user/complete-sign-in";

import { MFA_REQUIRED_RESPONSE, mfaRequiredBody } from "../../mfa/mfa.schema";

const responses = {
  200: {
    content: {
      "application/json": {
        schema: z.object({
          id: z.number(),
        }),
      },
    },
    description: "URL",
  },
  202: {
    content: {
      "application/json": {
        schema: z.object({
          email: z.string().nullable(),
          emailRequired: z.literal(true),
        }),
      },
    },
    description:
      "The provider shared no verified email. The visitor confirms one through an emailed link (`/pending/{providerId}/email`); `email` is the provider's unverified suggestion, if any",
  },
  400: {
    content: {
      "application/json": {
        schema: z.object({ error: z.literal("access_denied") }),
      },
    },
    description:
      "The state is unknown, expired, already used, from another browser or for another provider, or the provider's answer does not hold. `access_denied`: the visitor cancelled there",
  },
  403: {
    content: {
      "application/json": {
        schema: z.union([zodAccountOnHold, zodAccountDeletionHold]),
      },
    },
    description:
      "The connected account is on hold (`{ error: 'account_on_hold' }`), or scheduled for deletion. No session starts until `POST /sign_in/cancel-deletion` confirms with `token`",
  },
  ...MFA_REQUIRED_RESPONSE,
  409: {
    content: {
      "application/json": {
        schema: z.object({
          email: z.string(),
          hasPassword: z.boolean(),
          linkToken: z.string(),
        }),
      },
    },
    description:
      "An account with this email already exists; the body carries what the link step needs",
  },
  422: {
    content: {
      "application/json": {
        schema: z.object({ error: z.literal("email_unavailable") }),
      },
    },
    description:
      "The provider shared no verified email and this install cannot send one to confirm",
  },
};

/** Turns what came of the round trip into the answer both callbacks give. */
const answer = async (
  c: Context<EnvVitNode>,
  callback: Promise<SSOCallbackOutcome>,
) => {
  const outcome = await unlessOnHold(callback);
  if (!outcome) return c.json(ACCOUNT_ON_HOLD_BODY, 403);

  if (outcome.kind === "email_required") {
    return c.json({ email: outcome.email, emailRequired: true as const }, 202);
  }

  if (outcome.kind === "cancelled") {
    return c.json({ error: "access_denied" as const }, 400);
  }

  if (outcome.kind === "email_unavailable") {
    return c.json({ error: "email_unavailable" as const }, 422);
  }

  if (outcome.kind === "link_required") {
    return c.json(
      {
        email: outcome.email,
        hasPassword: outcome.hasPassword,
        linkToken: outcome.linkToken,
      },
      409,
    );
  }

  const result = await completeSignIn(c, {
    admin: false,
    method: "sso",
    userId: outcome.userId,
  });
  if (result.kind === "mfa_required") {
    return c.json(mfaRequiredBody(result), 401);
  }
  if (result.kind === "deletion_hold") return c.json(result.hold, 403);

  return c.json({ id: outcome.userId }, 200);
};

const params = z.object({
  providerId: z.string(),
});

export const callbackRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description: "SSO Callback",
    path: "/{providerId}/callback",
    request: {
      params,
      query: z.object({
        code: z.string().min(1).max(4096),
        state: z.string().min(1).max(256),
        user: z.string().max(2048).optional().openapi({
          description:
            "Extra profile data some providers post back on a first authorization (Apple's `user`). Untrusted.",
        }),
      }),
    },
    responses,
  },
  handler: async c => {
    const { providerId } = c.req.valid("param");
    const { code, state, user } = c.req.valid("query");

    return await answer(
      c,
      new SSOModel(c).callback({
        code,
        params: user === undefined ? {} : { user },
        providerId,
        state,
      }),
    );
  },
});

/** The same for a provider that answers with signed parameters, not a code. */
export const assertionCallbackRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "SSO callback of a provider that answers with signed OpenID 2.0 parameters. Send them unchanged; the adapter checks them with the provider",
    path: "/{providerId}/callback",
    request: {
      params,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.strictObject({
              assertion: zodSsoAssertion,
              state: z.string().min(1).max(256),
            }),
          },
        },
      },
    },
    responses,
  },
  handler: async c => {
    const { providerId } = c.req.valid("param");
    const { assertion, state } = c.req.valid("json");

    return await answer(
      c,
      new SSOModel(c).callback({ assertion, providerId, state }),
    );
  },
});
