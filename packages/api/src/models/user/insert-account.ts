import type { Context } from "hono";

import { eq, inArray, or, sql } from "drizzle-orm";

import { core_users } from "@/database/users";
import {
  findAccountsOfMailbox,
  findAccountsOfMailboxes,
} from "@/lib/user-email-lookup";

/** The database or an open transaction. */
export type AccountDatabase = Omit<Context["var"]["db"], "$client">;

/** What another account has already, and the ids of those accounts. */
export interface TakenIdentity {
  /** `name` is the display name or the name code made from it. */
  kind: "email" | "name";
  userIds: number[];
}

type NewAccount = typeof core_users.$inferInsert;
type AccountRow = typeof core_users.$inferSelect;

const SIGN_UP_LOCK_KEY = "core_users:sign_up";

/**
 * Puts everything that creates accounts one after another until the
 * transaction ends. Take it before you read who exists.
 */
export const lockSignUps = async (tx: AccountDatabase): Promise<void> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${SIGN_UP_LOCK_KEY}))`,
  );
};

const findTakenIdentity = async (
  tx: AccountDatabase,
  { email, name, nameCode }: Pick<NewAccount, "email" | "name" | "nameCode">,
): Promise<null | TakenIdentity> => {
  const mailbox = await findAccountsOfMailbox(tx, email);
  if (mailbox.length > 0) {
    return { kind: "email", userIds: mailbox.map(({ id }) => id) };
  }
  const named = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(or(eq(core_users.name, name), eq(core_users.nameCode, nameCode)));

  return named.length > 0
    ? { kind: "name", userIds: named.map(({ id }) => id) }
    : null;
};

/**
 * Stores an account, or says which part of its identity is taken. The one
 * insert into `core_users`. Call {@link lockSignUps} first in the same
 * transaction, which stays usable when something is taken.
 */
export const insertAccount = async (
  tx: AccountDatabase,
  values: NewAccount,
): Promise<{ account: AccountRow } | { taken: TakenIdentity }> => {
  const taken = await findTakenIdentity(tx, values);
  if (taken) return { taken };

  // Staff can rename a member without the lock, so the check above may miss a
  // name or an address that is being taken right now. This waits for them.
  const [account] = await tx
    .insert(core_users)
    .values(values)
    .onConflictDoNothing()
    .returning();
  if (account) return { account };

  const takenMeanwhile = await findTakenIdentity(tx, values);
  if (takenMeanwhile) return { taken: takenMeanwhile };

  // Another unique constraint: Postgres names it in the error.
  const [other] = await tx.insert(core_users).values(values).returning();

  return { account: other };
};

/**
 * Insert a checked batch with distinct canonical addresses, names and codes.
 * Hold the sign-up lock. A concurrent rename can still win the unique index,
 * in which case the whole statement fails and the caller rolls back.
 */
export const insertAccounts = async (
  tx: AccountDatabase,
  values: NewAccount[],
): Promise<{ ids: Map<string, number> } | { taken: TakenIdentity }> => {
  const emails = values.map(value => value.email);
  const existing = await findAccountsOfMailboxes(tx, emails);
  if (existing.length) {
    return { taken: { kind: "email", userIds: existing.map(row => row.id) } };
  }
  const names = values.map(value => value.name);
  const codes = values.map(value => value.nameCode);
  const named = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(
      or(inArray(core_users.name, names), inArray(core_users.nameCode, codes)),
    );
  if (named.length) {
    return { taken: { kind: "name", userIds: named.map(row => row.id) } };
  }

  const rows = await tx
    .insert(core_users)
    .values(values)
    .returning({ email: core_users.email, id: core_users.id });

  return { ids: new Map(rows.map(row => [row.email, row.id])) };
};
