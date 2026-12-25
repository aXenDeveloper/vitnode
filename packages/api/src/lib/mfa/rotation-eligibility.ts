import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { SignInMethod } from "@/models/user/complete-sign-in";

import { core_users_mfa } from "@/database/mfa";
import { core_users } from "@/database/users";
import { assertNoAccountDeletion } from "@/lib/account-deletion/sign-in-hold";
import { isStaff } from "@/lib/check-staff-permission";
import { mustVerifyEmail } from "@/models/email-verification";

/**
 * Whether a sign-in may replace an imported authenticator, asked at every step
 * so that nothing changed in between: the factor is still there, an AdminCP
 * sign-in still has admin access and no deletion scheduled, and a password or
 * passkey sign-in still has a confirmed email. Account holds are checked by
 * `lockEligibleAccount`.
 *
 * @throws {HTTPException} 403
 */
export const assertCanRotateMfa = async (
  c: Context,
  {
    admin,
    method,
    userId,
  }: { admin: boolean; method: SignInMethod; userId: number },
): Promise<void> => {
  // Neither can belong to an account whose first sign-in is still to come.
  if (method === "deletion_cancel" || method === "sign_up") {
    throw new HTTPException(403);
  }

  const [user] = await c
    .get("db")
    .select({
      emailVerified: core_users.emailVerified,
      enabledAt: core_users_mfa.enabledAt,
    })
    .from(core_users)
    .innerJoin(core_users_mfa, eq(core_users_mfa.userId, core_users.id))
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user?.enabledAt) throw new HTTPException(403);

  if (admin) {
    if (!(await isStaff(c, { live: true, type: "admin", userId }))) {
      throw new HTTPException(403);
    }
    await assertNoAccountDeletion(c as Context<EnvVitNode>, userId);
  } else if (method !== "sso" && mustVerifyEmail(c, user)) {
    throw new HTTPException(403);
  }
};
