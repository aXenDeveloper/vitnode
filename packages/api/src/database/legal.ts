import { sql } from "drizzle-orm";
import {
  camelCase,
  check,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  LegalDocumentKind,
  LegalTermsAction,
  LegalTranslation,
} from "@/lib/legal";

import { LEGAL_DOCUMENT_KINDS, LEGAL_TERMS_ACTIONS } from "@/lib/legal";

import { core_users } from "./users";

/**
 * One control row per legal document kind (`terms`, `privacy`). Every write
 * that must be ordered with a publication - announcing a version, accepting
 * the Terms - locks this row first (`SELECT ... FOR UPDATE`), and it holds the
 * last allocated version number. The migration seeds both rows.
 */
export const core_legal_documents = camelCase.table.withRLS(
  "core_legal_documents",
  t => ({
    kind: t
      .varchar({ enum: LEGAL_DOCUMENT_KINDS, length: 16 })
      .$type<LegalDocumentKind>()
      .primaryKey(),
    /** The highest version number allocated; `0` before the first announcement. */
    lastVersion: t.integer().notNull().default(0),
    updatedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);

/**
 * The one editable draft of each document. Saves name the `revision` they
 * edited (optimistic concurrency); announcing names it too. The draft stays
 * after an announcement, linked to the version it produced, so the next edit
 * starts from the text that was published.
 */
export const core_legal_drafts = camelCase.table.withRLS(
  "core_legal_drafts",
  t => ({
    kind: t
      .varchar({ enum: LEGAL_DOCUMENT_KINDS, length: 16 })
      .$type<LegalDocumentKind>()
      .primaryKey()
      .references(() => core_legal_documents.kind, { onDelete: "cascade" }),
    /** The version this draft was created from, or `null` for a blank draft. */
    sourceVersion: t.integer(),
    /** Increases by one with every save. */
    revision: t.integer().notNull().default(0),
    translations: t.jsonb().$type<LegalTranslation[]>().notNull().default([]),
    /** Proposed effective time; `null` means "immediately on announcement". */
    effectiveAt: t.timestamp({ withTimezone: true }),
    termsAction: t
      .varchar({ enum: LEGAL_TERMS_ACTIONS, length: 16 })
      .$type<LegalTermsAction>()
      .notNull()
      .default("inform"),
    /** The version this revision was announced as; `null` while unpublished. */
    announcedVersion: t.integer(),
    updatedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    updatedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);

/**
 * Immutable published versions. Status is never stored: a version is
 * upcoming before `effectiveAt`, effective while it is the newest version
 * past `effectiveAt`, archived afterwards - all against the database clock.
 */
export const core_legal_versions = camelCase.table.withRLS(
  "core_legal_versions",
  t => ({
    id: t.serial().primaryKey(),
    kind: t
      .varchar({ enum: LEGAL_DOCUMENT_KINDS, length: 16 })
      .$type<LegalDocumentKind>()
      .notNull()
      .references(() => core_legal_documents.kind, { onDelete: "restrict" }),
    version: t.integer().notNull(),
    /** The frozen fallback language for readers whose language is missing. */
    defaultLanguageCode: t.varchar({ length: 20 }).notNull(),
    /** Frozen title, body, change summary and acceptance statement per language. */
    translations: t.jsonb().$type<LegalTranslation[]>().notNull(),
    action: t
      .varchar({ enum: LEGAL_TERMS_ACTIONS, length: 16 })
      .$type<LegalTermsAction>()
      .notNull(),
    announcedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    effectiveAt: t.timestamp({ withTimezone: true }).notNull(),
    publishedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    /** The announce request's key: a retried request finds this row instead of creating another. */
    requestKey: t.uuid().notNull(),
    /** The draft revision that was announced. */
    draftRevision: t.integer().notNull(),
  }),
  t => [
    uniqueIndex("core_legal_versions_kind_version_key").on(t.kind, t.version),
    uniqueIndex("core_legal_versions_request_key").on(t.requestKey),
    check(
      "core_legal_versions_effective_check",
      sql`${t.effectiveAt} >= ${t.announcedAt}`,
    ),
  ],
);

/**
 * Append-only Terms acceptances: one row per member and exact version, with
 * the server's time and the language the member was shown. Never created for
 * existing accounts by a migration, an email open or a notice dismissal.
 */
export const core_legal_acceptances = camelCase.table.withRLS(
  "core_legal_acceptances",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    versionId: t
      .integer()
      .notNull()
      .references(() => core_legal_versions.id, { onDelete: "restrict" }),
    /** The language of the text and statement the member accepted. */
    languageCode: t.varchar({ length: 20 }).notNull(),
    /** Where it was given: `sign_up` or `prompt` (the acceptance screen). */
    source: t.varchar({ length: 16 }).notNull(),
    acceptedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.versionId] }),
    index("core_legal_acceptances_version_idx").on(t.versionId),
  ],
);

/**
 * Dismissed Privacy Policy notices: one row per member and exact version.
 * A dismissal is not consent and never counts as a Terms acceptance.
 */
export const core_legal_notice_dismissals = camelCase.table.withRLS(
  "core_legal_notice_dismissals",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    versionId: t
      .integer()
      .notNull()
      .references(() => core_legal_versions.id, { onDelete: "restrict" }),
    dismissedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.userId, t.versionId] })],
);

/** Campaign states: fanning out recipients, then done once every delivery settled. */
export const LEGAL_CAMPAIGN_STATUSES = [
  "fanning_out",
  "sending",
  "done",
] as const;

/**
 * One announcement email campaign per version, written in the announce
 * transaction. `boundaryUserId` freezes who qualifies (members whose id was
 * allocated at announcement); `cursorUserId` is the keyset position of the
 * fan-out, so a crashed run resumes where it stopped.
 */
export const core_legal_email_campaigns = camelCase.table.withRLS(
  "core_legal_email_campaigns",
  t => ({
    versionId: t
      .integer()
      .primaryKey()
      .references(() => core_legal_versions.id, { onDelete: "cascade" }),
    status: t
      .varchar({ enum: LEGAL_CAMPAIGN_STATUSES, length: 16 })
      .notNull()
      .default("fanning_out"),
    boundaryUserId: t.integer().notNull(),
    cursorUserId: t.integer().notNull().default(0),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    completedAt: t.timestamp({ withTimezone: true }),
  }),
);

/**
 * Delivery outcomes, as far as the provider reports them:
 * `queued` (not tried yet), `attempted` (claimed by a worker),
 * `accepted` (the provider took the message - not proof of inbox delivery),
 * `skipped` (no longer eligible or no address; see `skipReason`) and
 * `failed` (retries exhausted; staff can retry from the AdminCP).
 */
export const LEGAL_DELIVERY_STATUSES = [
  "queued",
  "attempted",
  "accepted",
  "skipped",
  "failed",
] as const;

export type LegalDeliveryStatus = (typeof LEGAL_DELIVERY_STATUSES)[number];

/**
 * One row per version and member, unique, so reruns never mail anyone twice
 * from VitNode's side. No address is stored: it is resolved when sending.
 */
export const core_legal_email_deliveries = camelCase.table.withRLS(
  "core_legal_email_deliveries",
  t => ({
    id: t.bigserial({ mode: "number" }).primaryKey(),
    versionId: t
      .integer()
      .notNull()
      .references(() => core_legal_versions.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    status: t
      .varchar({ enum: LEGAL_DELIVERY_STATUSES, length: 16 })
      .$type<LegalDeliveryStatus>()
      .notNull()
      .default("queued"),
    attempts: t.integer().notNull().default(0),
    /** When a worker may (re)try it; also the lease end of an `attempted` row. */
    nextAttemptAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Why it was skipped: `deleted`, `deletion_pending`, `no_email` or `unverified_email`. */
    skipReason: t.varchar({ length: 32 }),
    /** The provider's message id once it accepted the message. */
    providerMessageId: t.varchar({ length: 255 }),
    /** A short, sanitized error: no addresses, payloads or provider secrets. */
    lastError: t.varchar({ length: 500 }),
    updatedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("core_legal_email_deliveries_version_user_key").on(
      t.versionId,
      t.userId,
    ),
    index("core_legal_email_deliveries_due_idx").on(t.status, t.nextAttemptAt),
    index("core_legal_email_deliveries_user_idx").on(t.userId),
  ],
);
