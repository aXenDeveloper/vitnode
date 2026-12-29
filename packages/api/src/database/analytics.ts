import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { core_users } from "./users";

/**
 * "This member was active on the site on this UTC day" - the only fact kept
 * about activity: no time, page, device or address. One row per member and
 * day however often they come back; erasing the account erases its rows.
 */
export const core_analytics_member_days = camelCase.table.withRLS(
  "core_analytics_member_days",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    day: t.date({ mode: "string" }).notNull(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.day] }),
    index("core_analytics_member_days_day_idx").on(t.day, t.userId),
  ],
);

/**
 * Views of one content record accepted on one UTC day, written with the
 * lifetime count in `core_content_views` and by the same rules. Says nothing
 * about who viewed. Goes with the record.
 */
export const core_analytics_content_views = camelCase.table.withRLS(
  "core_analytics_content_views",
  t => ({
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    day: t.date({ mode: "string" }).notNull(),
    count: t.bigint({ mode: "number" }).notNull().default(0),
  }),
  t => [
    primaryKey({ columns: [t.contentTypeId, t.itemId, t.day] }),
    index("core_analytics_content_views_day_idx").on(t.day, t.contentTypeId),
  ],
);

/**
 * Distinct active members of the 1, 7 and 30 days ending on `day`, rebuilt
 * from `core_analytics_member_days` by the `analytics-refresh` job. A finished
 * day with no row, or with `dirtyAt` set, is waiting to be built. Until then a
 * marked row keeps its last counts; `computedAt` 1970-01-01 means it has none.
 */
export const core_analytics_active_days = camelCase.table.withRLS(
  "core_analytics_active_days",
  t => ({
    day: t.date({ mode: "string" }).primaryKey(),
    active1: t.integer().notNull(),
    active7: t.integer().notNull(),
    active30: t.integer().notNull(),
    computedAt: t.timestamp().notNull().defaultNow(),
    dirtyAt: t.timestamp(),
  }),
);

/**
 * The days a collected series is complete for, as closed intervals of whole
 * UTC days; `endsOn` is null while collection is on. `owner` is `collector`
 * for the site's own collection. Anything else (a demo run) owns its rows and
 * removes them without touching the collector's.
 */
export const core_analytics_coverage = camelCase.table.withRLS(
  "core_analytics_coverage",
  t => ({
    id: t.serial().primaryKey(),
    series: t
      .varchar({ enum: ["member_activity", "content_views"], length: 32 })
      .notNull(),
    owner: t.varchar({ length: 64 }).notNull().default("collector"),
    startsOn: t.date({ mode: "string" }).notNull(),
    endsOn: t.date({ mode: "string" }),
  }),
  t => [index("core_analytics_coverage_series_idx").on(t.series, t.startsOn)],
);

/**
 * How the background jobs went, one row each: 1 is `analytics-refresh`, which
 * also holds the oldest day still kept, and 2 is `analytics-reconcile`.
 */
export const core_analytics_state = camelCase.table.withRLS(
  "core_analytics_state",
  t => ({
    id: t.integer().primaryKey().default(1),
    /** The last success. */
    refreshedAt: t.timestamp(),
    failedAt: t.timestamp(),
    /** For the logs and the AdminCP: a short message, never data. */
    error: t.varchar({ length: 500 }),
    keptFrom: t.date({ mode: "string" }),
  }),
);
