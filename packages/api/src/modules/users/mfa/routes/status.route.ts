import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { countRecoveryCodesLeft, findMfa } from "@/models/mfa";

import { requireSignedInUser } from "../../passkeys/lib/failure";

export const zodMfaStatus = z.object({
  /** When the authenticator app was confirmed; `null` while off. */
  enabledAt: z.date().nullable(),
  /** Whether turning it on or off asks for the current password. */
  hasPassword: z.boolean(),
  /** Unused recovery codes; `0` while off. */
  recoveryCodesLeft: z.number().int(),
});

export const mfaStatusRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in member's two-factor sign-in: whether an authenticator app is on, and how many recovery codes are left. Never returns the secret.",
    path: "/",
    responses: {
      200: {
        content: { "application/json": { schema: zodMfaStatus } },
        description: "Two-factor status",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const [mfa, [account]] = await Promise.all([
      findMfa(c, user.id),
      c
        .get("db")
        .select({ password: core_users.password })
        .from(core_users)
        .where(eq(core_users.id, user.id))
        .limit(1),
    ]);
    const enabledAt = mfa?.enabledAt ?? null;

    return c.json(
      {
        enabledAt,
        hasPassword: Boolean(account?.password),
        recoveryCodesLeft: enabledAt
          ? await countRecoveryCodesLeft(c, user.id)
          : 0,
      },
      200,
    );
  },
});
