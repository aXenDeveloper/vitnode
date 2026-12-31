import type { PgColumn } from "drizzle-orm/pg-core";

import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { ContentDatabase } from "./service";

import { core_users } from "../../database/users";

/** Member preferences and editorial placement for a serial-ID content model.
 * Export the returned tables from the plugin's database folder for Drizzle.
 * Bind the trusted table name and column at registration, never from a request.
 */
export const createContentReading = (prefix: string, id: () => PgColumn) => {
  const members = camelCase.table.withRLS(
    `${prefix}_reading`,
    t => ({
      userId: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
      itemId: t.integer().notNull().references(id, { onDelete: "cascade" }),
      progress: t.integer().notNull().default(0),
      muted: t.boolean().notNull().default(false),
      readAt: t.timestamp(),
    }),
    t => [primaryKey({ columns: [t.userId, t.itemId] }), index().on(t.itemId)],
  );
  const placements = camelCase.table.withRLS(
    `${prefix}_placements`,
    t => ({
      itemId: t.integer().notNull().references(id, { onDelete: "cascade" }),
      kind: t.varchar({ enum: ["pin", "feature"] }).notNull(),
      scope: t.integer().notNull().default(0),
      expiresAt: t.timestamp(),
      placedAt: t.timestamp().notNull().defaultNow(),
      actorId: t
        .integer()
        .references(() => core_users.id, { onDelete: "set null" }),
    }),
    t => [
      primaryKey({ columns: [t.itemId, t.kind, t.scope] }),
      index().on(t.scope, t.kind, t.placedAt),
    ],
  );

  return {
    members,
    placements,
    /** Supply only IDs cleared by the public service. */
    read: async (db: ContentDatabase, userId: number, ids: readonly number[]) =>
      ids.length === 0
        ? []
        : await db
            .select()
            .from(members)
            .where(
              and(
                eq(members.userId, userId),
                inArray(members.itemId, [...ids]),
              ),
            ),
    /** Partial updates preserve a concurrent mute or progress change. */
    save: async (
      db: ContentDatabase,
      userId: number,
      itemId: number,
      change: { muted: boolean } | { progress: number },
    ) => {
      const set = readingPatch(change, new Date());
      await db
        .insert(members)
        .values({ itemId, userId, ...set })
        .onConflictDoUpdate({ target: [members.userId, members.itemId], set });
    },
    /** Scope zero is global. Apply public visibility to the resulting candidates. */
    active: async (db: ContentDatabase, scope: number) =>
      await db
        .select()
        .from(placements)
        .where(
          and(
            eq(placements.scope, scope),
            or(
              isNull(placements.expiresAt),
              gt(placements.expiresAt, new Date()),
            ),
          ),
        )
        .orderBy(desc(placements.placedAt), placements.itemId, placements.kind)
        .limit(100),
    /** Check the editor's moderation grant and category membership before calling. */
    place: async (
      db: ContentDatabase,
      actorId: number,
      itemId: number,
      change: {
        kind: "pin" | "feature";
        scope: number;
        enabled: boolean;
        expiresAt: Date | null;
      },
    ) => {
      const { enabled, kind, scope, expiresAt } = change;
      if (!enabled) {
        await db
          .delete(placements)
          .where(
            and(
              eq(placements.itemId, itemId),
              eq(placements.kind, kind),
              eq(placements.scope, scope),
            ),
          );
        return;
      }
      const set = { actorId, expiresAt, placedAt: new Date() };
      await db
        .insert(placements)
        .values({ itemId, kind, scope, ...set })
        .onConflictDoUpdate({
          target: [placements.itemId, placements.kind, placements.scope],
          set,
        });
    },
  };
};

/** A partial reading is unfinished. Muting never marks anything read. */
export const readingPatch = (
  change: { muted: boolean } | { progress: number },
  now: Date,
) => {
  if ("muted" in change) return { muted: change.muted };
  const { progress } = change;
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
    throw new RangeError("Progress must be a whole percentage.");
  }
  return { progress, readAt: progress === 100 ? now : null };
};
