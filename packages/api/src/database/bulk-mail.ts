import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { RichTextDocument } from "../content/rich-text/document";
import type {
  BulkMailAudience,
  BulkMailKind,
  BulkMailStatus,
} from "../lib/bulk-mail/const";

import { BULK_MAIL_KINDS, BULK_MAIL_STATUSES } from "../lib/bulk-mail/const";
import { core_users } from "./users";

/**
 * One bulk email: a newsletter or an account notice, written per language in
 * AdminCP → Users → Bulk mail and sent in batches by the `bulk-mail-batch`
 * queue task. `cursorUserId` is the keyset cursor - the last user id handed
 * to the provider - so a paused or crashed send continues after it.
 */
export const core_bulk_mails = camelCase.table.withRLS(
  "core_bulk_mails",
  t => ({
    id: t.serial().primaryKey(),
    kind: t
      .varchar({ enum: BULK_MAIL_KINDS, length: 16 })
      .$type<BulkMailKind>()
      .notNull(),
    /** Per language; a member's language falls back to the default language. */
    subject: t
      .jsonb()
      .$type<{ languageCode: string; value: string }[]>()
      .notNull(),
    body: t
      .jsonb()
      .$type<{ languageCode: string; value: RichTextDocument }[]>()
      .notNull(),
    audience: t.jsonb().$type<BulkMailAudience>().notNull(),
    /** Required for `notice`; kept for the audit log, never shown to members. */
    noticeReason: t.text(),
    status: t
      .varchar({ enum: BULK_MAIL_STATUSES, length: 16 })
      .$type<BulkMailStatus>()
      .notNull()
      .default("draft"),
    scheduledAt: t.timestamp(),
    /** Keyset cursor: last user id handed to the provider. Resume continues after it. */
    cursorUserId: t.integer().notNull().default(0),
    /** Recipient count frozen when sending starts. */
    totalRecipients: t.integer(),
    sentCount: t.integer().notNull().default(0),
    failedCount: t.integer().notNull().default(0),
    createdById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    startedAt: t.timestamp(),
    completedAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    index("core_bulk_mails_status_scheduled_idx").on(t.status, t.scheduledAt),
    index("core_bulk_mails_created_at_id_idx").on(t.createdAt, t.id),
  ],
);

/** Only failures are stored - a million-member send does not write a million rows. */
export const core_bulk_mail_failures = camelCase.table.withRLS(
  "core_bulk_mail_failures",
  t => ({
    mailId: t
      .integer()
      .notNull()
      .references(() => core_bulk_mails.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    error: t.varchar({ length: 255 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.mailId, t.userId] })],
);
