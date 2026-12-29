import type { Context } from "hono";

import { core_analytics_member_days } from "@/database/analytics";
import { describeError } from "@/lib/error-details";

import { analyticsDayOf } from "./range";

/** Members remembered per process; past it the longest known are asked again. */
const MAX_REMEMBERED = 50_000;

/** A broken table would otherwise be logged once per heartbeat. */
const WARN_EVERY_MS = 60_000;

interface DayMemory {
  day: string;
  userIds: Set<number>;
  warnedAt: number;
}

/**
 * Who this process has already stored today, per database. Only spares
 * queries: the primary key keeps a day unique across tabs, processes and
 * restarts. A database client that lives for one request starts out empty.
 */
const memories = new WeakMap<object, DayMemory>();

const memoryOf = (db: object, day: string): DayMemory => {
  let memory = memories.get(db);
  if (!memory) {
    memory = { day, userIds: new Set(), warnedAt: 0 };
    memories.set(db, memory);
  }
  if (memory.day < day) {
    memory.day = day;
    memory.userIds.clear();
  }

  return memory;
};

/**
 * Notes that a signed-in member was active on the site on the UTC day of
 * `now`: a visible tab's heartbeat, or something they just published. Stores
 * the member and the day, once, and nothing else. Members who browse
 * anonymously count too, because reports only ever show totals.
 *
 * Does nothing with `analytics.collect: false`. Never throws: a failure is
 * logged and the member's next activity tries again. Server-only.
 */
export const recordMemberDay = async (
  c: Context,
  userId: number,
  now = new Date(),
): Promise<void> => {
  let memory: DayMemory | undefined;
  try {
    if (!c.get("core").analytics.collect) return;

    const db = c.get("db");
    const day = analyticsDayOf(now);
    memory = memoryOf(db, day);
    if (memory.day === day && memory.userIds.has(userId)) return;

    await db
      .insert(core_analytics_member_days)
      .values({ day, userId })
      .onConflictDoNothing();

    // Another request may have moved the memory past midnight meanwhile.
    if (memory.day !== day) return;
    if (memory.userIds.size >= MAX_REMEMBERED) {
      const [oldest] = memory.userIds;
      memory.userIds.delete(oldest);
    }
    memory.userIds.add(userId);
  } catch (error) {
    if (memory) {
      if (Date.now() - memory.warnedAt < WARN_EVERY_MS) return;
      memory.warnedAt = Date.now();
    }
    try {
      await c
        .get("log")
        .warn(
          `Analytics: a member's activity was not recorded. ${describeError(error)}`,
        );
    } catch {
      // The log is in the same database.
    }
  }
};
