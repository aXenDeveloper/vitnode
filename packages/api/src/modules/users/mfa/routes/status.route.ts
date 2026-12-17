import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { isStaff } from "@/lib/check-staff-permission";
import { isMfaRequired } from "@/lib/mfa/policy.server";
import { countRecoveryCodesLeft, findMfa } from "@/models/mfa";

import { requireSignedInUser } from "../../passkeys/lib/failure";

export const zodMfaStatus = z.object({
  /** When the authenticator app was confirmed; `null` while off. */
  enabledAt: z.date().nullable(),
  /** Whether turning it on or off asks for the current password. */
  hasPassword: z.boolean(),
  /** Unused recovery codes; `0` while off. */
  recoveryCodesLeft: z.number().int(),
  /** Signing in with a passkey asks for no code. */
  passkeysSkipCode: z.boolean(),
  /** A role or the site requires it, so it cannot be turned off. */
  required: z.boolean(),
});

/** The two-factor status of one account, as its owner sees it. */
export const readMfaStatus = async (
  c: Context,
  { admin, user }: { admin: boolean; user: { id: number; roleId: number } },
): Promise<z.output<typeof zodMfaStatus>> => {
  const [mfa, [account], required] = await Promise.all([
    findMfa(c, user.id),
    c
      .get("db")
      .select({ password: core_users.password })
      .from(core_users)
      .where(eq(core_users.id, user.id))
      .limit(1),
    isMfaRequired(c, { admin, user }),
  ]);
  const enabledAt = mfa?.enabledAt ?? null;

  return {
    enabledAt,
    hasPassword: Boolean(account?.password),
    recoveryCodesLeft: enabledAt ? await countRecoveryCodesLeft(c, user.id) : 0,
    passkeysSkipCode: c.get("core").authorization.twoFactor.passkeysCount,
    required,
  };
};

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

    return c.json(
      await readMfaStatus(c, {
        admin: await isStaff(c, { type: "admin", userId: user.id }),
        user,
      }),
      200,
    );
  },
});
