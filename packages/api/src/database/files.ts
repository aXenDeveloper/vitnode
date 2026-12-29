import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  camelCase,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { core_ai_runs } from "./ai";
import { core_languages } from "./languages";
import { core_users } from "./users";

/** Virtual member directories are independent of storage paths. */
export const core_media_folders = camelCase.table.withRLS(
  "core_media_folders",
  t => ({
    id: t.serial().primaryKey(),
    name: t.varchar({ length: 255 }).notNull(),
    userId: t
      .integer()
      .notNull()
      .references((): AnyPgColumn => core_users.id, { onDelete: "cascade" }),
    parentId: t.integer().references((): AnyPgColumn => core_media_folders.id, {
      onDelete: "set null",
    }),
    trashedAt: t.timestamp(),
    expiresAt: t.timestamp(),
  }),
  t => [
    index("core_media_folders_user_idx").on(t.userId, t.parentId),
    index("core_media_folders_expires_idx")
      .on(t.expiresAt)
      .where(sql`${t.expiresAt} is not null`),
  ],
);

export const core_files = camelCase.table.withRLS(
  "core_files",
  t => ({
    id: t.serial().primaryKey(),
    name: t.varchar({ length: 255 }).notNull(),
    key: t.varchar({ length: 512 }).notNull().unique(),
    folder: t.varchar({ length: 255 }).notNull(),
    mimeType: t.varchar({ length: 255 }),
    size: t.integer().notNull().default(0),
    userId: t.integer().references(() => core_users.id, {
      onDelete: "set null",
    }),
    pluginId: t.varchar({ length: 100 }),
    metadata: t.jsonb().$type<Record<string, unknown>>().notNull().default({}),
    mediaFolderId: t
      .integer()
      .references(() => core_media_folders.id, { onDelete: "set null" }),
    mediaTags: t.jsonb().$type<string[]>().notNull().default([]),
    mediaUpdatedAt: t.timestamp(),
    mediaTrashedAt: t.timestamp(),
    mediaExpiresAt: t.timestamp(),
    mediaVersionOf: t
      .integer()
      .references((): AnyPgColumn => core_files.id, { onDelete: "set null" }),
    fingerprint: t.varchar({ length: 64 }),
    altPolicy: t
      .varchar({ enum: ["automatic", "manual", "disabled"], length: 16 })
      .notNull()
      .default("automatic"),
    // `private` objects live in the storage adapter's private store and are
    // served only through an authorized route; `public` ones have a public
    // URL anybody holding it can open.
    visibility: t
      .varchar({ enum: ["public", "private"], length: 16 })
      .notNull()
      .default("public"),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    index("core_media_files_folder_idx").on(t.userId, t.mediaFolderId, t.id),
    index("core_media_files_expiry_idx")
      .on(t.mediaExpiresAt)
      .where(sql`${t.mediaExpiresAt} is not null`),
    index("core_media_files_version_idx")
      .on(t.mediaVersionOf)
      .where(sql`${t.mediaVersionOf} is not null`),
    index("core_media_files_fingerprint_idx").on(t.userId, t.fingerprint),
    // A member's file list: filtered by owner, newest first by default.
    index("core_files_user_created_at_id_idx").on(t.userId, t.createdAt, t.id),
    index("core_files_created_at_id_idx").on(t.createdAt, t.id),
  ],
);

export const core_files_alt = camelCase.table.withRLS(
  "core_files_alt",
  t => ({
    id: t.serial().primaryKey(),
    fileId: t
      .integer()
      .notNull()
      .references(() => core_files.id, { onDelete: "cascade" }),
    languageCode: t
      .varchar({ length: 32 })
      .notNull()
      .references(() => core_languages.code, { onDelete: "cascade" }),
    text: t.text().notNull(),
    origin: t.varchar({ enum: ["ai", "human"], length: 10 }).notNull(),
    fileFingerprint: t.varchar({ length: 64 }),
    runId: t.integer().references(() => core_ai_runs.id, {
      onDelete: "set null",
    }),
    updatedById: t.integer().references(() => core_users.id, {
      onDelete: "set null",
    }),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    uniqueIndex("core_files_alt_file_language_unique").on(
      t.fileId,
      t.languageCode,
    ),
  ],
);

export const core_files_alt_analysis = camelCase.table.withRLS(
  "core_files_alt_analysis",
  t => ({
    id: t.serial().primaryKey(),
    fileId: t
      .integer()
      .notNull()
      .references(() => core_files.id, { onDelete: "cascade" }),
    fileFingerprint: t.varchar({ length: 64 }).notNull(),
    description: t.text().notNull(),
    runId: t.integer().references(() => core_ai_runs.id, {
      onDelete: "set null",
    }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("core_files_alt_analysis_file_unique").on(
      t.fileId,
      t.fileFingerprint,
    ),
  ],
);

export const core_files_alt_state = camelCase.table.withRLS(
  "core_files_alt_state",
  t => ({
    fileId: t
      .integer()
      .primaryKey()
      .references(() => core_files.id, { onDelete: "cascade" }),
    status: t
      .varchar({
        enum: ["pending", "completed", "failed", "waiting_budget", "skipped"],
        length: 20,
      })
      .notNull(),
    lastError: t.varchar({ length: 255 }),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    index("core_files_alt_state_status_idx")
      .on(t.status)
      .where(sql`status <> 'completed'`),
  ],
);

export const core_media_favorites = camelCase.table.withRLS(
  "core_media_favorites",
  t => ({
    fileId: t
      .integer()
      .notNull()
      .references(() => core_files.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references((): AnyPgColumn => core_users.id, { onDelete: "cascade" }),
  }),
  t => [uniqueIndex("core_media_favorites_unique").on(t.userId, t.fileId)],
);
