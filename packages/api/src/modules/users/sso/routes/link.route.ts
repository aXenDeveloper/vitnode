import { z } from "zod";

import { buildRoute } from "@/builders";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import {
  ACCOUNT_ON_HOLD_BODY,
  unlessOnHold,
  zodAccountOnHold,
} from "@/lib/account-holds/auth-state";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import { SSOModel } from "@/models/sso";
import { completeSignIn } from "@/models/user/complete-sign-in";

import { USER_PASSWORD_MAX_LENGTH } from "../../lib/credential-limits";
import { MFA_REQUIRED_RESPONSE, mfaRequiredBody } from "../../mfa/mfa.schema";

export const zodSsoLinkSchema = z.object({
  password: z
    .string()
    .min(1)
    .max(USER_PASSWORD_MAX_LENGTH)
    .openapi({ example: "Test123!" }),
  token: z.string().min(16).max(2048),
});

export const linkRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description:
      "Link an SSO identity to the existing account it shares an email with, proving ownership with that account's password",
    path: "/{providerId}/link",
    request: {
      params: z.object({
        providerId: z.string(),
      }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodSsoLinkSchema,
          },
        },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({
              id: z.number(),
            }),
          },
        },
        description: "Identity linked and user signed in",
      },
      400: {
        description: "The link token is invalid or has expired",
      },
      403: {
        content: {
          "application/json": {
            schema: z.union([zodAccountOnHold, zodAccountDeletionHold]),
          },
        },
        description:
          "Wrong password (no body). `{ error: 'account_on_hold' }` when the password is right and the account is on hold; nothing is linked. For an account scheduled for deletion the identity is linked but no session starts: `{ error: 'account_deletion_pending', scheduledAt, token }` until `POST /sign_in/cancel-deletion` confirms with that token",
      },
      ...MFA_REQUIRED_RESPONSE,
      409: {
        description: "The provider account is already linked to another user",
      },
    },
  },
  handler: async c => {
    assertPasswordSignInEnabled(c);
    const { providerId } = c.req.valid("param");
    const { password, token } = c.req.valid("json");
    const linked = await unlessOnHold(
      new SSOModel(c).link({ password, providerId, token }),
    );
    if (!linked) return c.json(ACCOUNT_ON_HOLD_BODY, 403);
    const { userId } = linked;
    const result = await completeSignIn(c, {
      admin: false,
      method: "sso",
      userId,
    });
    if (result.kind === "mfa_required") {
      return c.json(mfaRequiredBody(result), 401);
    }
    if (result.kind === "deletion_hold") return c.json(result.hold, 403);

    return c.json({ id: userId }, 201);
  },
});
