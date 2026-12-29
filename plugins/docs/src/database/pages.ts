import type { RichTextDocument } from "@vitnode/api/content";

import { defineContentType, field } from "@vitnode/api/content";
import { createContentModel } from "@vitnode/api/content/server";
import { camelCase, uniqueIndex } from "drizzle-orm/pg-core";

import type { DocItem } from "@/api/types";

/**
 * Each translation has its own draft, URL reservation and independent release.
 * The editorial service owns optimistic locking, revisions and audit records.
 * Only explicit publication copies a version into the public projection below.
 */
export const pageContent = createContentModel(
  defineContentType({
    id: "docs.page",
    tableName: "docs_pages",
    admin: { permissionModule: "pages", titleField: "title" },
    publication: true,
    editorial: { revisions: { retention: 20 } },
    fields: {
      locale: field.text({ required: true, maxLength: 35 }),
      path: field.text({ required: true, maxLength: 512 }),
      kind: field.enum({
        required: true,
        values: ["page", "folder", "link", "separator"],
      }),
      title: field.text({ required: true, maxLength: 255 }),
      description: field.text({ required: true, maxLength: 500 }),
      icon: field.text({ required: true, maxLength: 64 }),
      href: field.text({ required: true, maxLength: 2048 }),
      position: field.number({ required: true, integer: true, min: 0 }),
      content: field.richText({
        nullable: true,
        mentions: false,
        uploads: true,
      }),
    },
    indexes: [{ on: ["locale", "path"], unique: true }],
  }),
);

export const docs_pages = pageContent.table;

/** Public queries never join the working copies or the revision history. */
export const docs_publications = camelCase.table.withRLS(
  "docs_publications",
  t => ({
    id: t
      .integer()
      .primaryKey()
      .references(() => docs_pages.id, { onDelete: "cascade" }),
    version: t.integer().notNull(),
    locale: t.varchar({ length: 35 }).notNull(),
    path: t.varchar({ length: 512 }).notNull(),
    metadata: t.jsonb().$type<DocItem>().notNull(),
    content: t.jsonb().$type<RichTextDocument>().notNull(),
  }),
  table => [uniqueIndex("docs_publications_url").on(table.locale, table.path)],
);

/** Resolve by page id, so another rename never creates a redirect chain. */
export const docs_redirects = camelCase.table.withRLS(
  "docs_redirects",
  t => ({
    id: t.serial().primaryKey(),
    pageId: t
      .integer()
      .notNull()
      .references(() => docs_pages.id, { onDelete: "cascade" }),
    locale: t.varchar({ length: 35 }).notNull(),
    path: t.varchar({ length: 512 }).notNull(),
  }),
  table => [uniqueIndex("docs_redirects_url").on(table.locale, table.path)],
);

/** A release pins this singleton only when the deployment check activates it. */
export const docs_deployment = camelCase.table.withRLS(
  "docs_deployment",
  t => ({
    id: t.integer().primaryKey(),
    version: t.text().notNull(),
  }),
);
