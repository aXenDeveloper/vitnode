import type { SQLWrapper } from "drizzle-orm";

import { type SQL, sql } from "drizzle-orm";

/**
 * What stands before the `@` of a stored address, in lower case and without
 * dots and a `+tag`. Every spelling of one mailbox has the same key. The
 * opposite isn't true, so compare the found addresses with `canonicalizeEmail`.
 *
 * `core_users_email_mailbox_idx` is built on this expression, and Postgres only
 * uses it for the very same one: a change here needs a migration.
 */
export const emailMailboxKey = (email: SQLWrapper): SQL =>
  sql`replace(split_part(split_part(lower(${email}), '@', 1), '+', 1), '.', '')`;
