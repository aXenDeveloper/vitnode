import type { Context } from "hono";

import { eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createHash } from "node:crypto";

import { core_password_attempts as attempts } from "@/database/users";
import { canonicalizeEmail } from "@/lib/email-canonical";
import { findKnownDevice } from "@/lib/security-alerts";

type Database = Omit<Context["var"]["db"], "$client">;

const identifierFor = (key: string) =>
  createHash("sha256").update(canonicalizeEmail(key)).digest("hex");

/**
 * Counts one attempt against `key`, unless its pause has not ended yet.
 * `pauseMs` gets the attempts so far, this one included.
 *
 * @returns `false` during the pause. Nothing is counted then.
 */
export const takeAttempt = async (
  db: Database,
  key: string,
  {
    now = Date.now(),
    pauseMs,
    windowMs,
  }: {
    now?: number;
    pauseMs: (count: number) => number;
    /** The count starts over after this long without an attempt. */
    windowMs: number;
  },
): Promise<boolean> => {
  const identifier = identifierFor(key);

  return await db.transaction(async tx => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${"password:" + identifier}))`,
    );
    const [previous] = await tx
      .select()
      .from(attempts)
      .where(eq(attempts.identifier, identifier))
      .limit(1);
    if (previous && previous.retryAt.getTime() > now) return false;
    const count =
      previous && previous.expiresAt.getTime() > now
        ? previous.attempts + 1
        : 1;
    const values = {
      attempts: count,
      retryAt: new Date(now + pauseMs(count)),
      expiresAt: new Date(now + windowMs),
    };
    await tx
      .insert(attempts)
      .values({ identifier, ...values })
      .onConflictDoUpdate({ target: attempts.identifier, set: values });

    return true;
  });
};

/**
 * Counts a password check against `key`: an email address, or a key from
 * {@link signInAttemptKey} or {@link sessionAttemptKey}. Call it before hashing
 * so parallel requests cannot race past the budget. From the fifth attempt on
 * each one starts a pause, from 1 to 64 seconds.
 *
 * @returns `false` during the pause.
 */
export const takePasswordAttempt = async (
  db: Database,
  key: string,
): Promise<boolean> =>
  await takeAttempt(db, key, {
    pauseMs: count => (count < 5 ? 0 : 1000 * 2 ** Math.min(count - 5, 6)),
    windowMs: 15 * 60_000,
  });

/**
 * {@link takePasswordAttempt} for a sign-in.
 *
 * @throws {HTTPException} 403 during the pause.
 */
export const reservePasswordAttempt = async (
  db: Database,
  key: string,
): Promise<void> => {
  if (!(await takePasswordAttempt(db, key))) throw new HTTPException(403);
};

/**
 * What a public password check counts against. A browser the member signed in
 * from before has a count of its own, so somebody guessing elsewhere cannot
 * keep them out. All other browsers share one count per address.
 */
export const signInAttemptKey = async (
  c: Context,
  {
    email,
    userId,
  }: {
    email: string;
    /** `undefined` when the address has no account. */
    userId: number | undefined;
  },
): Promise<string> => {
  const device = await findKnownDevice(c, userId ?? 0);

  return device ? `device:${userId}:${device}` : email;
};

/**
 * What a password check inside a session counts against. Apart from the
 * sign-in counts, so neither can use up the other.
 */
export const sessionAttemptKey = (userId: number): string =>
  `identity:${userId}`;

export const clearPasswordAttempts = async (
  db: Database,
  key: string,
): Promise<void> => {
  await db.delete(attempts).where(eq(attempts.identifier, identifierFor(key)));
};
