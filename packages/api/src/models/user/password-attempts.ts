import type { Context } from "hono";

import { eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createHash } from "node:crypto";

import { core_password_attempts as attempts } from "@/database/users";
import { canonicalizeEmail } from "@/lib/email-canonical";

type Database = Omit<Context["var"]["db"], "$client">;

const identifierFor = (email: string) =>
  createHash("sha256").update(canonicalizeEmail(email)).digest("hex");

/** Reserve before hashing so parallel requests cannot race past the budget. */
export const reservePasswordAttempt = async (
  db: Database,
  email: string,
): Promise<void> => {
  const identifier = identifierFor(email);
  await db.transaction(async tx => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${"password:" + identifier}))`,
    );
    const [previous] = await tx
      .select()
      .from(attempts)
      .where(eq(attempts.identifier, identifier))
      .limit(1);
    const now = Date.now();
    if (previous && previous.retryAt.getTime() > now)
      throw new HTTPException(403);
    const count =
      previous && previous.expiresAt.getTime() > now
        ? previous.attempts + 1
        : 1;
    const delay = count < 5 ? 0 : 1000 * 2 ** Math.min(count - 5, 6);
    const values = {
      attempts: count,
      retryAt: new Date(now + delay),
      expiresAt: new Date(now + 15 * 60_000),
    };
    await tx
      .insert(attempts)
      .values({ identifier, ...values })
      .onConflictDoUpdate({ target: attempts.identifier, set: values });
  });
};

export const clearPasswordAttempts = async (
  db: Database,
  email: string,
): Promise<void> => {
  await db
    .delete(attempts)
    .where(eq(attempts.identifier, identifierFor(email)));
};
