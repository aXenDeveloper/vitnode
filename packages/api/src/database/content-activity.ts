import { camelCase, index } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_users } from "./users";

/**
 * What happened to a record that has a comment thread, shown to its readers
 * between the comments: closed, reopened, moved, renamed, tags changed, and
 * whatever a plugin records (a forum's pins and solutions). Public by design,
 * unlike `core_audit_logs`: an entry names its actor and what changed, never
 * an IP or a reason. `itemId` is the canonical id key; the rows of a deleted
 * record go in the deleting transaction, and a deleted account leaves its
 * entries without an actor.
 */
export const core_content_activity = camelCase.table.withRLS(
  "core_content_activity",
  t => ({
    id: t.bigserial({ mode: "number" }).primaryKey(),
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    /** Who defined `action`: `@vitnode/core` for the Content Engine's own. */
    pluginId: t.varchar({ length: 255 }).notNull(),
    action: t.varchar({ length: 64 }).notNull(),
    actorId: t.integer().references(() => core_users.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    /** What the reader is told: names and ids, already public. */
    data: t.jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    index("core_content_activity_item_idx").on(
      t.contentTypeId,
      t.itemId,
      t.createdAt,
    ),
    index("core_content_activity_actor_idx").on(t.actorId),
  ],
);
