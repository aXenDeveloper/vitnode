import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import type {
  IdentityConfirmationMethod,
  IdentityConfirmationRequiredError,
} from "@/lib/mfa/errors";

import { core_admin_sessions } from "@/database/admins";
import { core_sessions } from "@/database/sessions";
import { MFA_ERROR_CODES } from "@/lib/mfa/errors";
import { readIdentityConfirmedAt } from "@/lib/mfa/policy.server";
import { hashSessionToken } from "@/lib/session-token";

import { hasTotp } from "./mfa";
import { PasskeyModel } from "./passkey";

/** How long one confirmation covers further sensitive actions in this session. */
export const IDENTITY_CONFIRMATION_TTL_MS = 10 * 60_000;

/**
 * Remembers that the member just proved it is them with a second factor. Pass
 * the transaction that spends the code as `db`.
 */
export const markIdentityConfirmed = async (
  c: Context,
  { admin }: { admin: boolean },
  db: Pick<Context["var"]["db"], "update"> = c.get("db"),
): Promise<void> => {
  const { authorization } = c.get("core");
  const token = getCookie(
    c,
    admin ? authorization.adminCookieName : authorization.cookieName,
  );
  if (!token) return;

  const table = admin ? core_admin_sessions : core_sessions;
  await db
    .update(table)
    .set({ identityConfirmedAt: new Date() })
    .where(eq(table.token, await hashSessionToken(token)));
};

/** Whether the member may confirm with one of their passkeys. */
export const canConfirmWithPasskey = async (
  c: Context,
  userId: number,
): Promise<boolean> => {
  if (!c.get("core").authorization.passkeys.enabled) return false;
  if (!c.get("core").authorization.twoFactor.passkeysCount) return false;

  return (await new PasskeyModel(c).listPasskeys(userId)).length > 0;
};

/**
 * What a sensitive action still needs from this session, or `null` when it may
 * go on: the member has no second factor to ask for, or used it within
 * {@link IDENTITY_CONFIRMATION_TTL_MS}. Reads the AdminCP session when
 * the request passed its check, the normal one otherwise.
 */
export const missingIdentityConfirmation = async (
  c: Context,
): Promise<IdentityConfirmationRequiredError | null> => {
  // Not the path: a visitor may choose its last segment, such as a name.
  const adminUser = c.get("admin")?.user;
  const admin = Boolean(adminUser);
  const user = adminUser ?? c.get("user");
  if (!user || !(await hasTotp(c, user.id))) return null;

  const confirmedAt = await readIdentityConfirmedAt(c, { admin });
  if (
    confirmedAt &&
    Date.now() - confirmedAt.getTime() <= IDENTITY_CONFIRMATION_TTL_MS
  ) {
    return null;
  }

  const methods: IdentityConfirmationMethod[] = ["totp", "recovery"];
  if (await canConfirmWithPasskey(c, user.id)) methods.push("passkey");

  return { code: MFA_ERROR_CODES.identityConfirmationRequired, methods };
};

/**
 * Stops a handler until the member confirms it is them. Use it when only part
 * of a route is sensitive (changing an email inside a larger update);
 * otherwise set `confirmIdentity: true` on the route.
 *
 * @throws {HTTPException} `403 { code: "IDENTITY_CONFIRMATION_REQUIRED", methods }`.
 */
export const assertIdentityConfirmed = async (c: Context): Promise<void> => {
  const missing = await missingIdentityConfirmation(c);
  if (!missing) return;

  throw new HTTPException(403, {
    message: missing.code,
    res: Response.json(missing, {
      headers: { "Cache-Control": "no-store" },
      status: 403,
    }),
  });
};
