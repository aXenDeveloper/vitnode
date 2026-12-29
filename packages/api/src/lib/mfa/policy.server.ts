import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";

import { core_admin_sessions } from "@/database/admins";
import { core_sessions } from "@/database/sessions";
import { hashSessionToken } from "@/lib/session-token";
import { loadUserRoles } from "@/lib/user-roles";
import { hasTotp } from "@/models/mfa";

/** Who is asking, and with which of the two sessions. */
export interface SessionOwner {
  /** `true` for an AdminCP session, `false` for a normal one. */
  admin: boolean;
  user: { id: number; roleId: number };
}

/**
 * When this browser's session was last confirmed with a second factor, or
 * `null`. Server-only.
 */
export const readIdentityConfirmedAt = async (
  c: Context,
  { admin }: { admin: boolean },
): Promise<Date | null> => {
  const { authorization } = c.get("core");
  const token = getCookie(
    c,
    admin ? authorization.adminCookieName : authorization.cookieName,
  );
  if (!token) return null;

  const table = admin ? core_admin_sessions : core_sessions;
  const [row] = await c
    .get("db")
    .select({ identityConfirmedAt: table.identityConfirmedAt })
    .from(table)
    .where(eq(table.token, await hashSessionToken(token)))
    .limit(1);

  return row?.identityConfirmedAt ?? null;
};

/**
 * Whether the account must use two-factor sign-in: one of its roles says so,
 * or it uses the AdminCP and `authorization.twoFactor.requireForAdmins` is on. Server-only.
 */
export const isMfaRequired = async (
  c: Context,
  { admin, user }: SessionOwner,
): Promise<boolean> => {
  if (admin && c.get("core").authorization.twoFactor.requireForAdmins)
    return true;

  return (await loadUserRoles(c, user)).some(role => role.requireMfa);
};

/**
 * Whether the session may not go on until the member sets up an authenticator
 * app: the account needs a second factor, has none, and did not sign in with a
 * passkey that counts as one. Server-only.
 */
export const needsMfaEnrollment = async (
  c: Context,
  owner: SessionOwner,
): Promise<boolean> => {
  if (!(await isMfaRequired(c, owner))) return false;
  if (await hasTotp(c, owner.user.id)) return false;
  if (!c.get("core").authorization.twoFactor.passkeysCount) return true;

  return (await readIdentityConfirmedAt(c, owner)) === null;
};
