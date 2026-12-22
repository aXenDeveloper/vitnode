import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { userMfaRecoveryCodesRegeneratedEvent } from "@/events/users";
import { lockEligibleAccount } from "@/lib/account-holds/auth-state";
import { acceptMfaCode, hasTotp, replaceRecoveryCodes } from "@/models/mfa";

import { requireSignedInUser } from "../../passkeys/lib/failure";
import { MFA_INVALID, MFA_LOCKED_RESPONSE, zodMfaCode } from "../mfa.schema";

export const zodMfaRecoveryCodesSchema = z.object({
  /** The 6-digit code the authenticator app shows now. */
  code: zodMfaCode,
});

export const mfaRecoveryCodesRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Replace the signed-in member's recovery codes with ten new ones, confirmed with a current authenticator code. The old codes stop working; the new ones are shown once.",
    path: "/recovery-codes",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodMfaRecoveryCodesSchema } },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({ recoveryCodes: z.array(z.string()) }),
          },
        },
        description: "New recovery codes",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal(MFA_INVALID) }),
          },
        },
        description: "The code is wrong or expired",
      },
      401: { description: "Not signed in" },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal("not_enabled") }),
          },
        },
        description: "Two-factor sign-in is not on",
      },
      ...MFA_LOCKED_RESPONSE,
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { code } = c.req.valid("json");

    if (!(await hasTotp(c, user.id))) {
      return c.json({ error: "not_enabled" as const }, 404);
    }
    if (
      !(await acceptMfaCode(c, { allowRecovery: false, code, userId: user.id }))
    ) {
      return c.json({ error: MFA_INVALID }, 400);
    }

    const recoveryCodes = await c.get("db").transaction(async tx => {
      await lockEligibleAccount(c, tx, user.id);

      return await replaceRecoveryCodes(tx, user.id);
    });
    await c
      .get("events")
      .emit(userMfaRecoveryCodesRegeneratedEvent, { userId: user.id });

    return c.json({ recoveryCodes }, 201);
  },
});
