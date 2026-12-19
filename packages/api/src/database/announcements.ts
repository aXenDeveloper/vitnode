import { sql } from "drizzle-orm";
import {
  camelCase,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  AnnouncementAudience,
  AnnouncementPlacementKind,
  AnnouncementTone,
} from "@/lib/announcements/const";
import type { MultiLangValue } from "@/lib/helpers/lang-value";

import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_PLACEMENTS,
  ANNOUNCEMENT_TONES,
} from "@/lib/announcements/const";

import { core_roles } from "./roles";
import { core_users } from "./users";

/**
 * Moderator announcements. The status is never stored: it comes from
 * `publishedAt`, `pausedAt`, `archivedAt`, the UTC window and the clock (see
 * `deriveAnnouncementStatus`), so nothing has to run for a scheduled notice
 * to go live or a live one to expire.
 */
export const core_announcements = camelCase.table.withRLS(
  "core_announcements",
  t => ({
    id: t.serial().primaryKey(),
    /** Per-language `{ languageCode, value }` copy. Plain text, never HTML. */
    title: t.jsonb().$type<MultiLangValue>().notNull().default([]),
    body: t.jsonb().$type<MultiLangValue>().notNull().default([]),
    ctaLabel: t.jsonb().$type<MultiLangValue>().notNull().default([]),
    /** An internal path, checked on every write and read. */
    ctaHref: t.varchar({ length: 500 }),
    tone: t
      .varchar({ enum: ANNOUNCEMENT_TONES, length: 16 })
      .$type<AnnouncementTone>()
      .notNull()
      .default("info"),
    dismissible: t.boolean().notNull().default(true),
    priority: t.integer().notNull().default(0),
    placement: t
      .varchar({ enum: ANNOUNCEMENT_PLACEMENTS, length: 16 })
      .$type<AnnouncementPlacementKind>()
      .notNull()
      .default("site"),
    audience: t
      .varchar({ enum: ANNOUNCEMENT_AUDIENCES, length: 16 })
      .$type<AnnouncementAudience>()
      .notNull()
      .default("everyone"),
    /** Inclusive, UTC. `null` on a draft means "when published". */
    startsAt: t.timestamp({ withTimezone: true }),
    /** Exclusive, UTC. `null` keeps the notice up until someone ends it. */
    endsAt: t.timestamp({ withTimezone: true }),
    /** When it was activated; `null` while a draft. */
    publishedAt: t.timestamp({ withTimezone: true }),
    /** Whose publish rights keep it live; a notice whose publisher lost them stops showing. */
    publishedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    pausedAt: t.timestamp({ withTimezone: true }),
    archivedAt: t.timestamp({ withTimezone: true }),
    /** Bumps on a material edit (copy, call to action, tone); dismissals name it. */
    contentRevision: t.integer().notNull().default(1),
    /** Bumps on every write; edits name the version they started from. */
    version: t.integer().notNull().default(1),
    authorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    editorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    /** The editor's idempotency key for its create request, so a double submit creates one row. */
    requestKey: t.varchar({ length: 64 }),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: t
      .timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    // Delivery: published, not archived or paused, by window.
    index("core_announcements_active_idx")
      .on(t.placement, t.startsAt, t.endsAt)
      .where(
        sql`${t.publishedAt} is not null and ${t.archivedAt} is null and ${t.pausedAt} is null`,
      ),
    index("core_announcements_updated_idx").on(t.updatedAt, t.id),
    index("core_announcements_author_idx").on(t.authorId),
    uniqueIndex("core_announcements_request_key_idx")
      .on(t.authorId, t.requestKey)
      .where(sql`${t.requestKey} is not null`),
  ],
);

/**
 * Where a scoped announcement shows: registered resources (a forum, a
 * category), referenced by placement family and id. No foreign key - a
 * resource from a removed plugin or a deleted forum simply matches no page.
 */
export const core_announcements_targets = camelCase.table.withRLS(
  "core_announcements_targets",
  t => ({
    announcementId: t
      .integer()
      .notNull()
      .references(() => core_announcements.id, { onDelete: "cascade" }),
    family: t.varchar({ length: 64 }).notNull(),
    resourceId: t.varchar({ length: 64 }).notNull(),
    includeDescendants: t.boolean().notNull().default(false),
  }),
  t => [
    primaryKey({ columns: [t.announcementId, t.family, t.resourceId] }),
    index("core_announcements_targets_resource_idx").on(
      t.family,
      t.resourceId,
    ),
  ],
);

/** The roles a `roles` audience is limited to; primary and secondary roles both count. */
export const core_announcements_roles = camelCase.table.withRLS(
  "core_announcements_roles",
  t => ({
    announcementId: t
      .integer()
      .notNull()
      .references(() => core_announcements.id, { onDelete: "cascade" }),
    roleId: t
      .integer()
      .notNull()
      .references(() => core_roles.id, { onDelete: "cascade" }),
  }),
  t => [
    primaryKey({ columns: [t.announcementId, t.roleId] }),
    index("core_announcements_roles_role_idx").on(t.roleId),
  ],
);

/**
 * A member's dismissal of one notice, private to them: one row per member and
 * announcement, removed with the account and with the announcement when it is
 * archived. A notice whose `contentRevision` moved past the dismissed one
 * shows again, once.
 */
export const core_announcements_dismissals = camelCase.table.withRLS(
  "core_announcements_dismissals",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    announcementId: t
      .integer()
      .notNull()
      .references(() => core_announcements.id, { onDelete: "cascade" }),
    contentRevision: t.integer().notNull(),
    dismissedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.announcementId] }),
    index("core_announcements_dismissals_announcement_idx").on(
      t.announcementId,
    ),
  ],
);
