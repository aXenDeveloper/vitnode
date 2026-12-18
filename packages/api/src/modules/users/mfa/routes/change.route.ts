import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";

import { requireSignedInUser } from "../../passkeys/lib/failure";
import { MFA_INVALID, zodMfaCode, zodTotpSecret } from "../mfa.schema";

export const mfaTotpChangeRoute = buildRoute({
  confirmIdentity: true,
  route: {
    method: "post",
    description:
      'Start moving to another authenticator app: returns a new secret with its `otpauth://` URI. Needs a recent "confirm it\'s you" (an authenticator or recovery code, or a passkey). The current app keeps working until `POST /totp/change/confirm`.',
    path: "/totp/change",
    responses: {
      200: {
        content: { "application/json": { schema: zodTotpSecret } },
        description: "Secret created; show it once",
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
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { startTotpChange } = await import("../lib/totp-setup");
    const secret = await startTotpChange(c, user);

    return secret
      ? c.json(secret, 200)
      : c.json({ error: "not_enabled" as const }, 404);
  },
});

export const mfaTotpChangeConfirmRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Finish moving to another authenticator app with its first code. The old app stops working, the recovery codes stay, and every other device is signed out.",
    path: "/totp/change/confirm",
    request: {
      body: {
        required: true,
        content: {
          "application/json": { schema: z.object({ code: zodMfaCode }) },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ ok: z.literal(true) }) },
        },
        description: "The new app is in use",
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
            schema: z.object({ error: z.literal("setup_required") }),
          },
        },
        description: "No change was started (`POST /totp/change` first)",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { code } = c.req.valid("json");
    const { confirmTotpChange } = await import("../lib/totp-setup");
    const error = await confirmTotpChange(c, { code, userId: user.id });
    if (error === MFA_INVALID) return c.json({ error }, 400);
    if (error) return c.json({ error }, 409);

    return c.json({ ok: true as const }, 200);
  },
});
