import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  canConfirmWithPasskey,
  markIdentityConfirmed,
} from "@/models/identity-confirmation";
import { acceptMfaCode, hasTotp } from "@/models/mfa";
import { PasskeyError, PasskeyModel } from "@/models/passkey";

import { passkeyFailure } from "../../passkeys/lib/failure";
import {
  PASSKEY_ERROR_RESPONSES,
  zodPasskeyAuthenticationOptionsSchema,
  zodPasskeyAuthenticationResponseSchema,
} from "../../passkeys/passkeys.schema";
import { requireSessionUser } from "../lib/identity";
import { MFA_INVALID, MFA_LOCKED_RESPONSE, zodMfaCode } from "../mfa.schema";

const CONFIRMED_RESPONSE = {
  content: {
    "application/json": { schema: z.object({ ok: z.literal(true) }) },
  },
  description: "Confirmed for this session, for 10 minutes",
};

/**
 * The "confirm it's you" routes, once for the normal session (`users/mfa`) and
 * once for the AdminCP session (`admin/mfa`). Each confirms only the session
 * that called it.
 */
export const buildIdentityConfirmationRoutes = ({
  admin,
}: {
  admin: boolean;
}) => {
  const confirmWithCode = buildRoute({
    termsAcceptance: "exempt",
    route: {
      method: "post",
      description:
        "Confirm it is you with an authenticator code or an unused recovery code. Covers actions that answer `403 IDENTITY_CONFIRMATION_REQUIRED` for 10 minutes, in this session only.",
      path: "/confirm",
      request: {
        body: {
          required: true,
          content: {
            "application/json": { schema: z.object({ code: zodMfaCode }) },
          },
        },
      },
      responses: {
        200: CONFIRMED_RESPONSE,
        400: {
          content: {
            "application/json": {
              schema: z.object({ error: z.literal(MFA_INVALID) }),
            },
          },
          description: "The code is wrong, expired or already used",
        },
        401: { description: "Not signed in" },
        404: {
          content: {
            "application/json": {
              schema: z.object({ error: z.literal("not_enabled") }),
            },
          },
          description: "Two-factor sign-in is not on, so nothing asks for this",
        },
        ...MFA_LOCKED_RESPONSE,
      },
    },
    handler: async c => {
      const user = requireSessionUser(c, { admin });
      const { code } = c.req.valid("json");

      if (!(await hasTotp(c, user.id))) {
        return c.json({ error: "not_enabled" as const }, 404);
      }
      const confirmed = await acceptMfaCode(
        c,
        { code, userId: user.id },
        async tx => await markIdentityConfirmed(c, { admin }, tx),
      );
      if (!confirmed) return c.json({ error: MFA_INVALID }, 400);

      return c.json({ ok: true as const }, 200);
    },
  });

  const passkeyOptions = buildRoute({
    termsAcceptance: "exempt",
    route: {
      method: "post",
      description:
        "Start confirming it is you with a passkey. Issues a two-minute, single-use challenge for this member's passkeys only.",
      path: "/confirm/passkey/options",
      responses: {
        200: {
          content: {
            "application/json": {
              schema: zodPasskeyAuthenticationOptionsSchema,
            },
          },
          description: "WebAuthn request options for the browser",
        },
        ...PASSKEY_ERROR_RESPONSES,
      },
    },
    handler: async c => {
      const user = requireSessionUser(c, { admin });

      try {
        if (!(await canConfirmWithPasskey(c, user.id))) {
          throw new PasskeyError("not_found", 404);
        }

        return c.json(
          await new PasskeyModel(c).authenticationOptions("identity_confirm", {
            userId: user.id,
          }),
          200,
        );
      } catch (error) {
        return passkeyFailure(c, error);
      }
    },
  });

  const confirmWithPasskey = buildRoute({
    termsAcceptance: "exempt",
    route: {
      method: "post",
      description:
        "Finish confirming it is you with one of your own user-verified passkeys. Covers the same actions as `POST /confirm`.",
      path: "/confirm/passkey",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                response: zodPasskeyAuthenticationResponseSchema,
              }),
            },
          },
        },
      },
      responses: {
        200: CONFIRMED_RESPONSE,
        ...PASSKEY_ERROR_RESPONSES,
      },
    },
    handler: async c => {
      const user = requireSessionUser(c, { admin });
      const { response } = c.req.valid("json");

      try {
        if (!(await canConfirmWithPasskey(c, user.id))) {
          throw new PasskeyError("not_found", 404);
        }
        const { userId } = await new PasskeyModel(c).verifyAuthentication(
          response,
          "identity_confirm",
          { userId: user.id },
        );
        if (userId !== user.id) {
          throw new PasskeyError("verification_failed", 403);
        }
        await markIdentityConfirmed(c, { admin });

        return c.json({ ok: true as const }, 200);
      } catch (error) {
        return passkeyFailure(c, error);
      }
    },
  });

  return [confirmWithCode, passkeyOptions, confirmWithPasskey] as const;
};
