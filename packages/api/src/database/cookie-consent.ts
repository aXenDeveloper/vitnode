import { camelCase, index, uniqueIndex } from "drizzle-orm/pg-core";

import type {
  CookieConsentAction,
  CookieConsentCopy,
  OptionalCookieConsentPurpose,
} from "@/lib/cookie-consent";

import {
  COOKIE_CONSENT_ACTIONS,
  COOKIE_CONSENT_SOURCES,
} from "@/lib/cookie-consent";

import { core_users } from "./users";

/**
 * AdminCP → System → Cookies & privacy. One row (`id = 1`); a missing row
 * means no integration is enabled, so visitors see no banner and no optional
 * code runs. Integrations themselves are registered in code: this row only
 * enables them by id and overrides wording.
 */
export const core_cookie_consent_settings = camelCase.table.withRLS(
  "core_cookie_consent_settings",
  t => ({
    id: t.integer().primaryKey().default(1),
    /** Ids of registered integrations allowed to run once visitors agree. */
    enabledIntegrations: t.jsonb().$type<string[]>().notNull().default([]),
    /** Overridden banner, purpose and integration wording, per language. */
    copy: t.jsonb().$type<CookieConsentCopy>().notNull().default({}),
    /** A site path or https URL; `null` links the published Privacy Policy. */
    policyUrl: t.varchar({ length: 500 }),
    /** Days until a visitor is asked again. */
    lifetimeDays: t.integer().notNull().default(180),
    /** Increases by one with every save; a save names the one it edited. */
    revision: t.integer().notNull().default(0),
    updatedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    updatedAt: t
      .timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
);

/**
 * Pseudonymous proof of each cookie choice: one row per receipt revision.
 * The receipt id is a random UUID stored only in the visitor's own decision
 * cookie - no member id, IP address, user agent, URL or request body. Rows
 * are deleted `privacy.recordRetentionDays` after their choice expired, or
 * at once when the visitor asks to forget the choice.
 */
export const core_cookie_consent_records = camelCase.table.withRLS(
  "core_cookie_consent_records",
  t => ({
    id: t.bigserial({ mode: "number" }).primaryKey(),
    receiptId: t.uuid().notNull(),
    /** 1 for the first choice of a receipt, then +1 per change. */
    revision: t.integer().notNull(),
    action: t
      .varchar({ enum: COOKIE_CONSENT_ACTIONS, length: 16 })
      .$type<CookieConsentAction>()
      .notNull(),
    /** `banner` or `settings`. */
    source: t.varchar({ enum: COOKIE_CONSENT_SOURCES, length: 16 }).notNull(),
    /** The answer for each purpose that was active. */
    purposes: t
      .jsonb()
      .$type<Partial<Record<OptionalCookieConsentPurpose, boolean>>>()
      .notNull(),
    /** The policy version the visitor answered. */
    policyVersion: t.varchar({ length: 32 }).notNull(),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: t.timestamp({ withTimezone: true }).notNull(),
  }),
  t => [
    uniqueIndex("core_cookie_consent_records_receipt_revision_key").on(
      t.receiptId,
      t.revision,
    ),
    index("core_cookie_consent_records_expires_idx").on(t.expiresAt),
  ],
);
