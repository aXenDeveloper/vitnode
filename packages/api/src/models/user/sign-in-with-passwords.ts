import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_users } from "@/database/users";
import { matchesEmail, pickAccountForEmail } from "@/lib/user-email-lookup";

import { PasswordModel } from "../password";
import {
  clearPasswordAttempts,
  reservePasswordAttempt,
} from "./password-attempts";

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
      id: core_users.id,
      email: core_users.email,
      emailVerified: core_users.emailVerified,
      password: core_users.password,
    })
    .from(core_users)
    .where(matchesEmail(email))
    .limit(2);
  const user = pickAccountForEmail(candidates, email);

  const passwords = new PasswordModel();

  // Both branches derive a key before answering. Returning early here - which is
  // what this did - made "no account with that email" measurably faster than
  // "wrong password", so anyone could sift a list of addresses for the ones that
  // are registered simply by timing the 403s.
  if (!user?.password) {
    await passwords.verifyDummyPassword(password);

    throw new HTTPException(403);
  }

  const validPassword = await passwords.verifyPassword(password, user.password);

  if (!validPassword) {
    throw new HTTPException(403);
  }

  let passwordHash = user.password;
  if (passwords.needsUpgrade(passwordHash)) {
    const upgraded = await passwords.encryptPassword(password);
    const [updated] = await db
      .update(core_users)
      .set({ password: upgraded })
      .where(
        and(eq(core_users.id, user.id), eq(core_users.password, passwordHash)),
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
