import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_admin_sessions } from "@/database/admins";
import { core_mfa_challenges } from "@/database/mfa";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import { deleteAuthCookie } from "@/lib/auth-cookie";
import { hashSessionToken } from "@/lib/session-token";

import type { CompleteSignInResult } from "./complete-sign-in";

export const readPasswordState = async (
  c: Context,
  id: number,
  db: Pick<Context["var"]["db"], "select"> = c.get("db"),
) => {
  const [user] = await db
    .select({ passwordHash: core_users.password, id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, id))
    .limit(1);
  return user;
};

/** A concurrent reset may have committed between proof and session or challenge creation. */
export const checkPasswordSignIn = async (
  c: Context,
  data: { id: number; passwordHash: null | string },
  admin: boolean,
  result: CompleteSignInResult,
): Promise<void> => {
  if ((await readPasswordState(c, data.id))?.passwordHash === data.passwordHash)
    return;
  if (result.kind === "mfa_required") {
    await c
      .get("db")
      .delete(core_mfa_challenges)
      .where(
        eq(
          core_mfa_challenges.tokenHash,
          await hashSessionToken(result.challengeToken),
        ),
      );
  }
  if (result.kind !== "session") throw new HTTPException(403);
  const { token } = result;
  const hashed = await hashSessionToken(token);
  const { authorization } = c.get("core");
  if (admin) {
    await c
      .get("db")
      .delete(core_admin_sessions)
      .where(eq(core_admin_sessions.token, hashed));
    deleteAuthCookie(c, authorization.adminCookieName);
  } else {
    await c
      .get("db")
      .delete(core_sessions)
      .where(eq(core_sessions.token, hashed));
    deleteAuthCookie(c, authorization.cookieName);
  }

  throw new HTTPException(403);
};
