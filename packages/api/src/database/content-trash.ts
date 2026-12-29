import { camelCase, index, uniqueIndex } from "drizzle-orm/pg-core";

import {
  CONTENT_ID_KEY_LENGTH,
  CONTENT_TRASH_REASON_MAX_LENGTH,
} from "../content/const";
import { core_users } from "./users";

/**
 * What a record looked like on the site when it went to the Recycle Bin,
 * kept so the bin can say what a restore brings back without reading every
 * content table. The record's own columns stay untouched and are the truth.
 */
export interface ContentTrashPriorState {
  closed: boolean;
  hidden: boolean;
  /** `published` or `draft`, `null` for a type without publication. */
  status: null | string;
}

/**
 * The Recycle Bin's index: one row per trashed Content Engine record, written
 * in the same transaction as the record's own tombstone (`trashedAt`,
 * `trashOperationId`) and removed in the same transaction as its restore or
 * purge. It holds what the cross-type bin lists, filters and sorts by - never
 * a copy of the record. `operationId` matches the record's `trashOperationId`,
 * so a purge job that outlived a restore and a re-trash finds a different id
 * and touches nothing.
 */
export const core_content_trash = camelCase.table.withRLS(
  "core_content_trash",
  t => ({
    id: t.serial().primaryKey(),
    operationId: t.uuid().notNull(),
    pluginId: t.varchar({ length: 255 }).notNull(),
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    /** The container the record was filed in, for the bin's filter and moderator scope. */
    containerDefinitionId: t.varchar({ length: 100 }),
    containerId: t.integer(),
    /** The thread root or parent record, when the record answers one. */
    parentContentTypeId: t.varchar({ length: 100 }),
    parentItemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }),
    /** The display title when it was trashed, for search in the bin. */
    title: t.varchar({ length: 255 }).notNull().default(""),
    priorState: t.jsonb().$type<ContentTrashPriorState>().notNull(),
    reason: t.varchar({ length: CONTENT_TRASH_REASON_MAX_LENGTH }),
    /** Null once the account that trashed it is erased. */
    trashedBy: t.integer().references(() => core_users.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    trashedAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
    /** Set while a purge holds the entry; a restore refuses until it clears. */
    purgeStartedAt: t.timestamp(),
    purgeAttempts: t.integer().notNull().default(0),
    /** Why the last purge attempt failed, as an error code the bin translates. */
    purgeError: t.varchar({ length: 100 }),
    purgeFailedAt: t.timestamp(),
  }),
  t => [
    uniqueIndex("core_content_trash_item_key").on(t.contentTypeId, t.itemId),
    uniqueIndex("core_content_trash_operation_key").on(t.operationId),
    index("core_content_trash_trashed_at_idx").on(t.trashedAt, t.id),
    index("core_content_trash_expires_at_idx").on(t.expiresAt),
    index("core_content_trash_type_idx").on(t.contentTypeId, t.trashedAt),
    index("core_content_trash_container_idx").on(
      t.containerDefinitionId,
      t.containerId,
    ),
    index("core_content_trash_parent_idx").on(
      t.parentContentTypeId,
      t.parentItemId,
    ),
    index("core_content_trash_trashed_by_idx").on(t.trashedBy),
  ],
);
