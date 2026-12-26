import { core_files } from "@vitnode/api/database/files";
import { core_users } from "@vitnode/api/database/users";
import { sql } from "drizzle-orm";
import { camelCase, index, uniqueIndex } from "drizzle-orm/pg-core";

export const resources = camelCase.table.withRLS(
  "downloads_resources",
  t => ({
    id: t.serial().primaryKey(),
    name: t.varchar({ length: 120 }).notNull(),
    description: t.text().notNull(),
    published: t.boolean().notNull().default(false),
    createdBy: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [index("downloads_published_idx").on(t.published, t.id)],
);

export const editions = camelCase.table.withRLS(
  "downloads_editions",
  t => ({
    id: t.serial().primaryKey(),
    resourceId: t
      .integer()
      .notNull()
      .references(() => resources.id),
    name: t.varchar({ length: 120 }).notNull(),
    free: t.boolean().notNull(),
  }),
  t => [uniqueIndex("downloads_edition_name_idx").on(t.resourceId, t.name)],
);

export const releases = camelCase.table.withRLS(
  "downloads_releases",
  t => ({
    id: t.serial().primaryKey(),
    editionId: t
      .integer()
      .notNull()
      .references(() => editions.id),
    fileId: t
      .integer()
      .notNull()
      .unique()
      .references(() => core_files.id),
    version: t.varchar({ length: 64 }).notNull(),
    changelog: t.text().notNull(),
    publishedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: t.timestamp({ withTimezone: true }),
  }),
  t => [
    uniqueIndex("downloads_edition_version_idx").on(t.editionId, t.version),
  ],
);

// Every fulfillment has its own independent record, even on renewal. Keep
// its effective intervals for later reversal and release eligibility checks.
export const grants = camelCase.table.withRLS(
  "downloads_grants",
  t => ({
    id: t.serial().primaryKey(),
    editionId: t
      .integer()
      .notNull()
      .references(() => editions.id),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    source: t.text().notNull().unique(),
    renewalKey: t.text(),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: t.timestamp({ withTimezone: true }),
    refundPending: t.boolean().notNull().default(false),
    useFrom: t.timestamp({ withTimezone: true }).notNull(),
    downloadFrom: t.timestamp({ withTimezone: true }).notNull(),
    useUntil: t.timestamp({ withTimezone: true }),
    updatesUntil: t.timestamp({ withTimezone: true }),
    downloadUntil: t.timestamp({ withTimezone: true }),
    activationLimit: t.integer().notNull(),
  }),
  t => [
    index("downloads_grant_lookup_idx").on(t.userId, t.editionId, t.renewalKey),
  ],
);

export const activations = camelCase.table.withRLS(
  "downloads_activations",
  t => ({
    id: t.serial().primaryKey(),
    grantId: t
      .integer()
      .notNull()
      .references(() => grants.id, { onDelete: "cascade" }),
    label: t.varchar({ length: 120 }).notNull(),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    deactivatedAt: t.timestamp({ withTimezone: true }),
  }),
  t => [
    uniqueIndex("downloads_active_label_idx")
      .on(t.grantId, t.label)
      .where(sql`${t.deactivatedAt} is null`),
  ],
);

export const downloads = camelCase.table.withRLS(
  "downloads_log",
  t => ({
    id: t.serial().primaryKey(),
    grantId: t
      .integer()
      .notNull()
      .references(() => grants.id, { onDelete: "cascade" }),
    releaseId: t
      .integer()
      .notNull()
      .references(() => releases.id),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [index("downloads_grant_log_idx").on(t.grantId, t.createdAt)],
);
