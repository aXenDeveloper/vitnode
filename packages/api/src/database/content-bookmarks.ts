import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_users } from "./users";

/**
 * A member's private bookmark of one Content Engine record (a forum topic, an
 * article). One row per member and record; saving again keeps the first
 * `createdAt`. Only ids are stored, never a title or URL: the list resolves
 * the live record for the viewer each time, so a renamed slug, a new
 * translation or lost access is reflected at once. `itemId` is the canonical
 * id key (serial, bigint and UUID as text). Rows of a hard-deleted record go
 * in the deleting transaction; a hidden or trashed record keeps its rows and
 * simply stops appearing. Private: only `userId` ever reads their own rows.
 */
export const core_content_bookmarks = camelCase.table.withRLS(
  "core_content_bookmarks",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    /** Server time of the first save. */
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.contentTypeId, t.itemId] }),
    // The member's list with a total order for the cursor. Ascending, so the
    // newest-first `ORDER BY ... DESC` reads it backwards, nulls included.
    index("core_content_bookmarks_member_idx").on(
      t.userId,
      t.createdAt,
      t.contentTypeId,
      t.itemId,
    ),
    // Removing every bookmark of a deleted record.
    index("core_content_bookmarks_target_idx").on(t.contentTypeId, t.itemId),
  ],
);
