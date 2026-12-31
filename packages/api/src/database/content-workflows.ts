import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_users } from "./users";

/** Append-only snapshots. The last row is both current state and assignment. */
export const core_content_workflows = camelCase.table.withRLS(
  "core_content_workflows",
  t => ({
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    version: t.integer().notNull(),
    state: t.varchar({ length: 64 }).notNull(),
    action: t.varchar({ length: 64 }).notNull(),
    actorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    assigneeId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.contentTypeId, t.itemId, t.version] })],
);
