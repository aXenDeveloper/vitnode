import { z } from "zod";

import { buildRoute } from "@/builders";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import { SsoEmailCompletionModel } from "@/models/sso-email-completion";
import { json, jsonBody } from "@/modules/openapi";

import { MFA_REQUIRED_RESPONSE } from "../../mfa/mfa.schema";
import { answerSignIn } from "../lib/answer-sign-in";
import { pendingFailure } from "../lib/pending-failure";
import { providerParams, zodPendingError } from "../pending.schema";

export const zodSsoPendingConfirmSchema = z.object({
  token: z
    .string()
    .regex(/^[\w-]{43,128}$/)
    .openapi({ example: "Zm9vYmFyYmF6cXV4cXV1eHF1dXhxdXV4cXV1eHF1dXg" }),
});

export const ssoPendingConfirmRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "Confirm the address with the token from the emailed link, in the browser that started the sign-in. Works once: signs up a new member with the confirmed address, or - when it belongs to an account - answers with the link offer that account's password unlocks.",
    path: "/pending/{providerId}/confirm",
    request: {
      params: providerParams,
      body: jsonBody(zodSsoPendingConfirmSchema),
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Signed in"),
      400: json(
        zodPendingError,
        "`invalid_pending`: no pending sign-in in this browser (another browser, or expired). `invalid_link`: the link expired, was replaced or was already used",
      ),
      403: json(
        zodAccountDeletionHold,
        "The account is scheduled for deletion. No session starts until `POST /sign_in/cancel-deletion` confirms with `token`",
      ),
      ...MFA_REQUIRED_RESPONSE,
      409: json(
        z.object({
          email: z.string(),
          hasPassword: z.boolean(),
          linkToken: z.string(),
        }),
        "The confirmed address belongs to an account; the body carries what the link step needs",
      ),
    },
  },
  handler: async c => {
    const { providerId } = c.req.valid("param");
    const { token } = c.req.valid("json");

    let outcome: Awaited<ReturnType<SsoEmailCompletionModel["confirm"]>>;
    try {
      outcome = await new SsoEmailCompletionModel(c).confirm({
        providerId,
        token,
      });
    } catch (error) {
      return c.json({ error: pendingFailure(error).error }, 400);
    }

    return await answerSignIn(c, outcome);
  },
});
