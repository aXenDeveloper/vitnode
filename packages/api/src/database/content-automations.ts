import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_users } from "./users";

/** A recurring staff rule. An old queue message can never match a replacement. */
export const core_content_automations = camelCase.table.withRLS(
  "core_content_automations",
  t => ({
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    generation: t.uuid().notNull(),
    action: t.varchar({ length: 64 }).notNull(),
    trigger: t.varchar({ length: 32, enum: ["publish", "idle"] }).notNull(),
    days: t.integer().notNull(),
    dueAt: t.timestamp(),
    lastRunAt: t.timestamp(),
    ownerId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
  }),
  t => [primaryKey({ columns: [t.contentTypeId, t.itemId] })],
);
