import type { Context } from "hono";

import { and, eq, inArray, like, or } from "drizzle-orm";

import { core_users } from "@/database/users";
import {
  canonicalizeEmail,
  emailAliasDomains,
  normalizeEmailAddress,
} from "@/lib/email-canonical";
import { emailMailboxKey } from "@/lib/email-mailbox-key";

export const emailAliases = (email: string): string[] => {
  const normalized = normalizeEmailAddress(email);
  const canonical = canonicalizeEmail(normalized);

  return canonical === normalized ? [normalized] : [normalized, canonical];
};

/**
 * Finds accounts by the address as typed or its canonical form, which is how a
 * new account is stored. It misses an older account stored under another
 * spelling: before creating one, use {@link findAccountsOfMailbox}.
 */
export const matchesEmail = (email: string) =>
  inArray(core_users.email, emailAliases(email));

export const pickAccountForEmail = <T extends { email: string }>(
  rows: T[],
  email: string,
): T | undefined => {
  const normalized = normalizeEmailAddress(email);

  return rows.find(row => row.email === normalized) ?? rows[0];
};

/**
 * Every account whose address reaches the same mailbox as `email`, whichever
 * spelling it is stored under: `jan.kowalski@gmail.com` for
 * `jankowalski@googlemail.com`. Uses indexes only, so it stays cheap on a large
 * site. Server-only.
 */
export const findAccountsOfMailbox = async (
  db: Pick<Context["var"]["db"], "select">,
  email: string,
): Promise<{ email: string; id: number }[]> => {
  const canonical = canonicalizeEmail(email);
  const domains = emailAliasDomains(email);
  const mailbox = canonical
    .slice(0, canonical.lastIndexOf("@"))
    .replaceAll(".", "");
  const rows = await db
    .select({ email: core_users.email, id: core_users.id })
    .from(core_users)
    .where(
      domains.length === 0
        ? matchesEmail(email)
        : or(
            matchesEmail(email),
            and(
              eq(emailMailboxKey(core_users.email), mailbox),
              or(
                ...domains.map(domain => like(core_users.email, `%@${domain}`)),
              ),
            ),
          ),
    );

  return rows.filter(row => canonicalizeEmail(row.email) === canonical);
};

/** All earlier spellings of the requested mailboxes, in one indexed read. */
export const findAccountsOfMailboxes = async (
  db: Pick<Context["var"]["db"], "select">,
  emails: readonly string[],
): Promise<{ email: string; id: number }[]> => {
  if (!emails.length) return [];

  const wanted = new Set(emails.map(canonicalizeEmail));
  const keys = new Set<string>();
  for (const address of wanted) {
    if (emailAliasDomains(address).length) {
      keys.add(address.slice(0, address.lastIndexOf("@")).replaceAll(".", ""));
    }
  }
  const exact = inArray(core_users.email, emails.flatMap(emailAliases));
  const rows = await db
    .select({ email: core_users.email, id: core_users.id })
    .from(core_users)
    .where(
      keys.size
        ? or(exact, inArray(emailMailboxKey(core_users.email), [...keys]))
        : exact,
    );

  return rows.filter(row => wanted.has(canonicalizeEmail(row.email)));
};

/**
 * The account that the owner of `email` most likely means: the one stored under
 * the address as typed, else under its canonical form, else the only one stored
 * under another spelling of it. `null` when there is none, or when several other
 * spellings leave it open. It proves nothing about who is asking, so ask for the
 * account's password before you connect anything to it. Server-only.
 */
export const findAccountOfMailbox = async (
  db: Pick<Context["var"]["db"], "select">,
  email: string,
): Promise<null | { email: string; id: number }> => {
  const accounts = await findAccountsOfMailbox(db, email);
  const byAddress = new Map(accounts.map(row => [row.email, row]));
  for (const address of emailAliases(email)) {
    const account = byAddress.get(address);
    if (account) return account;
  }

  return accounts.length === 1 ? accounts[0] : null;
};
