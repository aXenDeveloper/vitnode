import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_users } from "@/database/users";
import {
  AccountOnHoldError,
  bindAuthProof,
  isAccountHeld,
} from "@/lib/account-holds/auth-state";
import { matchesEmail, pickAccountForEmail } from "@/lib/user-email-lookup";

import { PasswordModel } from "../password";
import {
  clearPasswordAttempts,
  reservePasswordAttempt,
} from "./password-attempts";

/**
 * Checks an email and password.
 *
 * @throws {AccountOnHoldError} The password is right and the account is on hold.
 * @throws {HTTPException} 403 for anything else that does not match.
 */
export const signInWithPassword = async ({
  email,
  password,
  c,
}: {
  c: Context;
  email: string;
  password: string;
}) => {
  const db = c.get("db");
  await reservePasswordAttempt(db, email);
  const candidates = await db
    .select({
      authRevision: core_users.authRevision,
      id: core_users.id,
      email: core_users.email,
      emailVerified: core_users.emailVerified,
      password: core_users.password,
    })
    .from(core_users)
    .where(matchesEmail(email))
    .limit(2);
  const user = pickAccountForEmail(candidates, email);

  // The password is checked against the account as it is now: a hold placed
  // and released while the key is derived makes this sign-in stale.
  if (user) bindAuthProof(c, user.id, { revision: user.authRevision });

  const passwords = new PasswordModel();

  // Both branches derive a key before answering. Returning early here - which is
  // what this did - made "no account with that email" measurably faster than
  // "wrong password", so anyone could sift a list of addresses for the ones that
  // are registered simply by timing the 403s.
  if (!user?.password) {
    await passwords.verifyDummyPassword(password);
    await isAccountHeld(db, user?.id ?? 0);

    throw new HTTPException(403);
  }

  const validPassword = await passwords.verifyPassword(password, user.password);

  // Looked up for a wrong password too: without the right one, neither the
  // answer nor the time it took may give a hold away.
  const held = await isAccountHeld(db, user.id);

  if (!validPassword) throw new HTTPException(403);
  if (held) {
    // The password is right, so coming back to look is not guessing.
    await clearPasswordAttempts(db, email);
    throw new AccountOnHoldError();
  }

  let passwordHash = user.password;
  if (passwords.needsUpgrade(passwordHash)) {
    // Derived outside any transaction: it is slow on purpose.
    const upgraded = await passwords.encryptPassword(password);
    const [updated] = await db
      .update(core_users)
      .set({ password: upgraded })
      // The revision too: a hold placed while the key was derived, even one
      // released since, must not leave a trace of this attempt.
      .where(
        and(
          eq(core_users.id, user.id),
          eq(core_users.password, passwordHash),
          eq(core_users.authRevision, user.authRevision),
        ),
      )
      .returning({ id: core_users.id });
    if (!updated) throw new HTTPException(403);
    passwordHash = upgraded;
  }
  await clearPasswordAttempts(db, email);
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    passwordHash,
  };
};
