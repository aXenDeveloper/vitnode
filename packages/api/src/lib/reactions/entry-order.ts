import type { SQL } from "drizzle-orm";

import { and, desc, eq, lt, or, sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";

import { core_reactions_entries } from "@/database/reactions";
import { cursorTextCast } from "@/lib/pagination-cursor";

const { createdAt, id } = core_reactions_entries;

/**
 * Newest first by the date a reaction was given. Ids don't follow that date:
 * an import writes old reactions after newer ones.
 */
export const NEWEST_ENTRIES_FIRST = [desc(createdAt), desc(id)] as const;

/** The entries that follow `cursor`, an entry's id, in {@link NEWEST_ENTRIES_FIRST}. */
export const entriesAfterCursor = async (
  db: ContentDatabase,
  cursor: number,
): Promise<SQL | undefined> => {
  const [position] = await db
    // As text: a `Date` drops the microseconds, and the entry would repeat.
    .select({ createdAt: sql<string>`${createdAt}::text` })
    .from(core_reactions_entries)
    .where(eq(id, cursor))
    .limit(1);
  // The member took it back between two pages, so only its id is left to go by.
  if (!position) return lt(id, cursor);
  const date = sql`${position.createdAt}::${cursorTextCast(createdAt)}`;

  return or(lt(createdAt, date), and(eq(createdAt, date), lt(id, cursor)));
};
