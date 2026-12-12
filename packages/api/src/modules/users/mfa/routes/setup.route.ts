import { z } from "@hono/zod-openapi";
import { isNull } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users_mfa } from "@/database/mfa";
import { sealSecret } from "@/lib/crypto/secret-box";
import { generateTotpSecret, totpUri } from "@/lib/mfa/totp";
import { loadApiSiteIdentity } from "@/lib/site-settings.server";
import { findMfa, mfaSecretPurpose } from "@/models/mfa";

import { USER_PASSWORD_MAX_LENGTH } from "../../lib/credential-limits";
import { requireSignedInUser } from "../../passkeys/lib/failure";
import { proveIdentity } from "../lib/identity";

export const zodMfaSetupSchema = z.object({
  /** Required when the account has a password. */
  password: z.string().max(USER_PASSWORD_MAX_LENGTH).optional(),
});

export const mfaTotpSetupRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Start setting up an authenticator app: creates a new secret (replacing one not confirmed yet) and returns it with its `otpauth://` URI for a QR code. Asks for the current password, or a sign-in within the last 10 minutes for an account without one. Nothing changes for sign-in until `POST /totp/enable` confirms a code.",
    path: "/totp/setup",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodMfaSetupSchema } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              /** Base32, for typing the key in by hand. */
              secret: z.string(),
              uri: z.string(),
            }),
          },
        },
        description: "Secret created; show it once",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.enum(["invalid_password", "password_required"]),
            }),
          },
        },
        description: "The password is missing or wrong",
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
      409: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal("already_enabled") }),
          },
        },
        description: "An authenticator app is already on",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { password } = c.req.valid("json");

    const proof = await proveIdentity(c, { password, userId: user.id });
    if (proof === "reauthentication_required") {
      return c.json({ error: proof }, 403);
    }
    if (proof) return c.json({ error: proof }, 400);

    if ((await findMfa(c, user.id))?.enabledAt) {
      return c.json({ error: "already_enabled" as const }, 409);
    }

    const secret = generateTotpSecret();
    const totpSecret = await sealSecret(c, mfaSecretPurpose(user.id), secret);
    // Only a pending row is ever replaced: an enabled secret stays, even when
    // two requests race past the check above.
    const [saved] = await c
      .get("db")
      .insert(core_users_mfa)
      .values({ totpSecret, userId: user.id })
      .onConflictDoUpdate({
        set: { createdAt: new Date(), lastUsedStep: null, totpSecret },
        setWhere: isNull(core_users_mfa.enabledAt),
        target: core_users_mfa.userId,
      })
      .returning({ userId: core_users_mfa.userId });
    if (!saved) return c.json({ error: "already_enabled" as const }, 409);

    const identity = await loadApiSiteIdentity(c);

    return c.json(
      {
        secret,
        uri: totpUri({
          issuer: identity.shortTitle,
          label: user.email,
          secret,
        }),
      },
      200,
    );
  },
});
