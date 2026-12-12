import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users_mfa } from "@/database/mfa";
import { userMfaEnabledEvent } from "@/events/users";
import { openSecret } from "@/lib/crypto/secret-box";
import { acceptTotpCode } from "@/lib/mfa/totp";
import { mfaEnabledNotification } from "@/lib/notifications/core-types";
import { findMfa, mfaSecretPurpose, replaceRecoveryCodes } from "@/models/mfa";

import { requireSignedInUser } from "../../passkeys/lib/failure";
import { revokeOtherDevices } from "../lib/identity";
import { MFA_INVALID, zodMfaCode } from "../mfa.schema";

export const zodMfaEnableSchema = z.object({
  /** The 6-digit code the authenticator app shows now. */
  code: zodMfaCode,
});

export const mfaTotpEnableRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Confirm the authenticator app set up with `POST /totp/setup` with its current code. Turns two-factor sign-in on, signs the member out of every other device, and returns ten recovery codes - shown once, never again.",
    path: "/totp/enable",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodMfaEnableSchema } },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({ recoveryCodes: z.array(z.string()) }),
          },
        },
        description: "Two-factor sign-in is on",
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
      409: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.enum(["already_enabled", "setup_required"]),
            }),
          },
        },
        description:
          "Already on, or no setup was started (`POST /totp/setup` first)",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { code } = c.req.valid("json");

    const row = await findMfa(c, user.id);
    if (!row) return c.json({ error: "setup_required" as const }, 409);
    if (row.enabledAt)
      return c.json({ error: "already_enabled" as const }, 409);

    const step = acceptTotpCode({
      code,
      lastUsedStep: null,
      secret: await openSecret(c, mfaSecretPurpose(user.id), row.totpSecret),
    });
    if (step === null) return c.json({ error: MFA_INVALID }, 400);

    const recoveryCodes = await c.get("db").transaction(async tx => {
      const [enabled] = await tx
        .update(core_users_mfa)
        .set({ enabledAt: new Date(), lastUsedStep: step })
        .where(
          and(
            eq(core_users_mfa.userId, user.id),
            eq(core_users_mfa.totpSecret, row.totpSecret),
            isNull(core_users_mfa.enabledAt),
          ),
        )
        .returning({ enabledAt: core_users_mfa.enabledAt });
      if (!enabled) return null;

      const codes = await replaceRecoveryCodes(tx, user.id);
      await c.get("notifications").publish({
        actorId: null,
        data: {},
        idempotencyKey: `mfa-enabled:${user.id}:${enabled.enabledAt?.getTime()}`,
        recipients: [user.id],
        tx,
        type: mfaEnabledNotification,
      });

      return codes;
    });
    if (!recoveryCodes) {
      return c.json({ error: "already_enabled" as const }, 409);
    }

    await c.get("events").emit(userMfaEnabledEvent, { userId: user.id });
    await revokeOtherDevices(c, user.id);

    return c.json({ recoveryCodes }, 201);
  },
});
