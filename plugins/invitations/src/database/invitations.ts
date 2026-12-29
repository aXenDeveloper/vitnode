import { core_users } from "@vitnode/api/database/users";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

/** Link secrets and optional recipient addresses are never stored as clear text. */
export const invitation_links = camelCase.table.withRLS(
  "invitation_links",
  t => ({
    id: t.serial().primaryKey(),
    tokenHash: t.varchar({ length: 64 }).notNull().unique(),
    emailHash: t.varchar({ length: 64 }),
    // Keep an obsolete ID on role deletion: refuse the link rather than
    // silently converting it into a different kind of invitation.
    roleId: t.integer(),
    maxUses: t.integer().notNull(),
    uses: t.integer().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
    revokedAt: t.timestamp(),
  }),
);

/** One use per account. Erasure removes the receipt without reopening a seat. */
export const invitation_claims = camelCase.table.withRLS(
  "invitation_claims",
  t => ({
    inviteId: t
      .integer()
      .notNull()
      .references(() => invitation_links.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    acceptedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.inviteId, t.userId] }),
    index("invitation_claims_user_idx").on(t.userId),
  ],
);
