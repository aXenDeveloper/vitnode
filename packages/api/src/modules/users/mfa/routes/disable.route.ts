import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { userMfaDisabledEvent } from "@/events/users";
import { lockEligibleAccount } from "@/lib/account-holds/auth-state";
import { isStaff } from "@/lib/check-staff-permission";
import { isMfaRequired } from "@/lib/mfa/policy.server";
import { mfaDisabledNotification } from "@/lib/notifications/core-types";
import { acceptMfaCode, deleteMfa, hasTotp } from "@/models/mfa";

import { USER_PASSWORD_MAX_LENGTH } from "../../lib/credential-limits";
import { requireSignedInUser } from "../../passkeys/lib/failure";
import { proveIdentity } from "../lib/identity";
import { MFA_INVALID, MFA_LOCKED_RESPONSE, zodMfaCode } from "../mfa.schema";

export const zodMfaDisableSchema = z.object({
  /** An authenticator code or an unused recovery code. */
  code: zodMfaCode,
  /** Required when the account has a password. */
  password: z.string().max(USER_PASSWORD_MAX_LENGTH).optional(),
});

export const mfaTotpDisableRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Turn two-factor sign-in off. Asks for the current password (or a sign-in within the last 10 minutes for an account without one) and a current authenticator or recovery code. Deletes the secret and every recovery code.",
    path: "/totp/disable",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodMfaDisableSchema } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ ok: z.literal(true) }) },
        },
        description: "Two-factor sign-in is off",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.enum([
                "invalid_password",
                MFA_INVALID,
                "password_required",
              ]),
            }),
          },
        },
        description: "The password or the code is missing or wrong",
      },
      401: { description: "Not signed in" },
      403: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.literal("reauthentication_required"),
            }),
          },
        },
        description:
          "The account has no password and this browser signed in more than 10 minutes ago",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal("not_enabled") }),
          },
        },
        description: "Two-factor sign-in is not on",
      },
      409: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal("required") }),
          },
        },
        description: "A role or the site requires two-factor sign-in",
      },
      ...MFA_LOCKED_RESPONSE,
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { code, password } = c.req.valid("json");

    if (!(await hasTotp(c, user.id))) {
      return c.json({ error: "not_enabled" as const }, 404);
    }
    const admin = await isStaff(c, {
      live: true,
      type: "admin",
      userId: user.id,
    });
    if (await isMfaRequired(c, { admin, user })) {
      return c.json({ error: "required" as const }, 409);
    }

    const proof = await proveIdentity(c, { password, userId: user.id });
    if (proof === "reauthentication_required") {
      return c.json({ error: proof }, 403);
    }
    if (proof) return c.json({ error: proof }, 400);

    if (!(await acceptMfaCode(c, { code, userId: user.id }))) {
      return c.json({ error: MFA_INVALID }, 400);
    }

    await c.get("db").transaction(async tx => {
      await lockEligibleAccount(c, tx, user.id);
      await deleteMfa(tx, user.id);
      await c.get("notifications").publish({
        actorId: null,
        data: { source: "user" as const },
        idempotencyKey: `mfa-disabled:${user.id}:${Date.now()}`,
        recipients: [user.id],
        tx,
        type: mfaDisabledNotification,
      });
    });
    await c
      .get("events")
      .emit(userMfaDisabledEvent, { source: "user", userId: user.id });

    return c.json({ ok: true as const }, 200);
  },
});
