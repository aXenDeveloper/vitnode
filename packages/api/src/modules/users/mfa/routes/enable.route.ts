import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";

import { requireSessionUser } from "../lib/identity";
import { MFA_INVALID, zodMfaCode } from "../mfa.schema";

const zodMfaEnableSchema = z.object({
  /** The 6-digit code the authenticator app shows now. */
  code: zodMfaCode,
});

/** For the normal session (`users/mfa`) and the AdminCP one (`admin/mfa`). */
export const buildTotpEnableRoute = ({ admin }: { admin: boolean }) =>
  buildRoute({
    mfaEnrollment: "exempt",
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
      const user = requireSessionUser(c, { admin });
      const { code } = c.req.valid("json");

      const { enableTotp } = await import("../lib/totp-setup");
      const result = await enableTotp(c, {
        admin,
        code,
        userId: user.id,
      });
      if (!("error" in result)) return c.json(result, 201);
      if (result.error === MFA_INVALID) {
        return c.json({ error: result.error }, 400);
      }

      return c.json({ error: result.error }, 409);
    },
  });
