import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";

/**
 * How often one Content Engine record (a forum topic, an article) was opened,
 * for content types with `views: true`. One row per record, created by its
 * first counted view; guests count too. `itemId` is the canonical id key, so
 * slug changes and localized pages share one count. Kept apart from the
 * content table so a view never locks the record an editor is saving. The row
 * of a deleted record goes in the deleting transaction.
 */
export const core_content_views = camelCase.table.withRLS(
  "core_content_views",
  t => ({
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    count: t.bigint({ mode: "number" }).notNull().default(0),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.contentTypeId, t.itemId] })],
);
