import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";

import { USER_PASSWORD_MAX_LENGTH } from "../../lib/credential-limits";
import { requireSessionUser } from "../lib/identity";
import { zodTotpSecret } from "../mfa.schema";

const zodMfaSetupSchema = z.object({
  /** Required when the account has a password. */
  password: z.string().max(USER_PASSWORD_MAX_LENGTH).optional(),
});

/** For the normal session (`users/mfa`) and the AdminCP one (`admin/mfa`). */
export const buildTotpSetupRoute = ({ admin }: { admin: boolean }) =>
  buildRoute({
    mfaEnrollment: "exempt",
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
              schema: zodTotpSecret,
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
      const user = requireSessionUser(c, { admin });
      const { password } = c.req.valid("json");

      const { startTotpSetup } = await import("../lib/totp-setup");
      const result = await startTotpSetup(c, { admin, password, user });
      if (!("error" in result)) return c.json(result, 200);
      if (result.error === "already_enabled") {
        return c.json({ error: result.error }, 409);
      }
      if (result.error === "reauthentication_required") {
        return c.json({ error: result.error }, 403);
      }

      return c.json({ error: result.error }, 400);
    },
  });
