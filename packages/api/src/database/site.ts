import { camelCase } from "drizzle-orm/pg-core";

import type { SiteNavigationDocument } from "@/lib/site-navigation";
import type { SiteSettingsSavedOverrides } from "@/lib/site-settings";
import type { SiteOfflineMessage } from "@/lib/site-status";

import { core_files } from "./files";
import { core_users } from "./users";

/** The non-image overrides, as `core_site_settings.overrides` stores them. */
export type StoredSiteSettingsOverrides = Omit<
  SiteSettingsSavedOverrides,
  "appIcon" | "favicon" | "logo" | "logoDark" | "socialImage"
> & { socialImageMode?: "generated" | "image" | "none" };

/**
 * Whether the public site is open. One row (`id = 1`); a missing row means
 * the site is online.
 */
export const core_site_status = camelCase.table.withRLS(
  "core_site_status",
  t => ({
    id: t.integer().primaryKey().default(1),
    offline: t.boolean().notNull().default(false),
    /** The reason shown to visitors: one rich-text document per language. */
    message: t.jsonb().$type<SiteOfflineMessage>().notNull().default([]),
    /** When the site plans to open. `null` means no countdown. */
    opensAt: t.timestamp({ withTimezone: true }),
    showCountdown: t.boolean().notNull().default(true),
    /** When `offline` last flipped. */
    changedAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
    changedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
);

/**
 * AdminCP → System → General: the site's name, branding, social sharing
 * defaults and manifest colors, as overrides of the code defaults. One row
 * (`id = 1`); a missing row means every value is inherited.
 *
 * The text, colors and modes live in `overrides` (absent key = inherited,
 * `null` = cleared). Images are foreign keys to `core_files` with
 * `ON DELETE RESTRICT`, so a published image cannot be deleted from the file
 * library while the site uses it.
 */
export const core_site_settings = camelCase.table.withRLS(
  "core_site_settings",
  t => ({
    id: t.integer().primaryKey().default(1),
    overrides: t
      .jsonb()
      .$type<StoredSiteSettingsOverrides>()
      .notNull()
      .default({}),
    logoFileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
    logoDarkFileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
    faviconFileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
    socialImageFileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
    appIcon192FileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
    appIcon512FileId: t
      .integer()
      .references(() => core_files.id, { onDelete: "restrict" }),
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
 * AdminCP → System → Navigation: the public header and mobile bottom bar.
 * One row (`id = 1`). A missing row, or `document = null`, means the
 * configured menus apply (inherit); a document - even one with empty menus -
 * replaces them. `revision` only grows, resets included, so every save and
 * reset gets a new public version.
 */
export const core_site_navigation = camelCase.table.withRLS(
  "core_site_navigation",
  t => ({
    id: t.integer().primaryKey().default(1),
    document: t.jsonb().$type<null | SiteNavigationDocument>(),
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
