/** Keeps the collected analytics data current, bounded and checked. */
import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_analytics_content_views,
  core_analytics_member_days,
  core_analytics_state,
} from "@/database/analytics";
import { pgErrorCode } from "@/lib/api/pg-error";

import type { AnalyticsStatus } from "./contract";

import {
  batchActiveDays,
  buildActiveDays,
  deleteActiveDays,
  loadActiveDayWork,
  markActiveDaysDirty,
  markDriftedActiveDays,
} from "./active-days";
import { ANALYTICS_STATE_ID, syncCoverage } from "./coverage";
import { addAnalyticsDays, analyticsDayOf } from "./range";

/** 240 days: a whole demo or a long outage in one cron run. */
const BATCHES_PER_RUN = 8;

/** Six missed runs of the ten-minute job. */
const STALE_AFTER_MS = 60 * 60_000;

const PURGE_ROWS = 10_000;
const PURGE_BATCHES = 50;

const state = core_analytics_state;

type AnalyticsJob = keyof typeof ANALYTICS_STATE_ID;

const saveState = async (
  db: ContentDatabase,
  job: AnalyticsJob,
  values: Omit<Partial<typeof state.$inferInsert>, "id">,
): Promise<void> => {
  await db
    .insert(state)
    .values({ id: ANALYTICS_STATE_ID[job], ...values })
    .onConflictDoUpdate({ set: values, target: state.id });
};

/** Fit for the AdminCP: a driver's message may quote a query or its values. */
const failureLabel = (error: unknown): string => {
  const code = pgErrorCode(error);
  if (code) return `Database error ${code}`.slice(0, 500);

  return (error instanceof Error ? error.name : "Unknown error").slice(0, 500);
};

/**
 * Builds the finished covered days that are missing, marked or were counted
 * too early, and drops the rows of days that are not covered. Safe to run
 * twice or at once: every day is replaced from the member days.
 *
 * @returns How many days are left when `maxBatches` stopped it.
 */
export const refreshActiveDays = async (
  db: ContentDatabase,
  {
    maxBatches = BATCHES_PER_RUN,
    now = new Date(),
    onProgress,
  }: {
    maxBatches?: number;
    now?: Date;
    onProgress?: (progress: { built: number; total: number }) => void;
  } = {},
): Promise<{ built: number; remaining: number }> => {
  const { pending, stray } = await loadActiveDayWork(db, now);
  await deleteActiveDays(db, stray);

  let built = 0;
  for (const days of batchActiveDays(pending).slice(0, maxBatches)) {
    await buildActiveDays(db, days, now);
    built += days.length;
    onProgress?.({ built, total: pending.length });
  }
  const remaining = pending.length - built;
  await saveState(db, "refresh", {
    error: null,
    failedAt: null,
    ...(remaining === 0 ? { refreshedAt: now } : {}),
  });

  return { built, remaining };
};

/**
 * Marks the days from `from` to `to` (every day without them) and builds
 * everything that is waiting, however long it takes. For the CLI and scripts,
 * never for a request.
 */
export const rebuildAnalytics = async (
  db: ContentDatabase,
  {
    from,
    now = new Date(),
    onProgress,
    to,
  }: {
    from?: string;
    now?: Date;
    onProgress?: (progress: { built: number; total: number }) => void;
    to?: string;
  } = {},
): Promise<{ built: number }> => {
  await markActiveDaysDirty(db, { from, to });
  const { built } = await refreshActiveDays(db, {
    maxBatches: Number.POSITIVE_INFINITY,
    now,
    onProgress,
  });

  return { built };
};

/** Only a success of the same job clears what this keeps. */
const recordingFailure = async <T>(
  db: ContentDatabase,
  job: AnalyticsJob,
  run: () => Promise<T>,
): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    await saveState(db, job, {
      error: failureLabel(error),
      failedAt: new Date(),
    }).catch(() => undefined);
    throw error;
  }
};

/**
 * One run of the `analytics-refresh` job: follows a changed
 * `analytics.collect`, then builds what is waiting. A failure is kept for the
 * AdminCP and thrown on, so cron logs it and tries again. Server-only.
 *
 * @returns How many days are left for a next run.
 */
export const runAnalyticsRefresh = async (
  c: Context<EnvVitNode>,
): Promise<{ remaining: number }> => {
  const db = c.get("db");

  return await recordingFailure(db, "refresh", async () => {
    await syncCoverage(db, c.get("core").analytics.collect);

    return await refreshActiveDays(db);
  });
};

const purgeBefore = async (
  db: ContentDatabase,
  table: Table,
  day: string,
): Promise<void> => {
  for (let batch = 0; batch < PURGE_BATCHES; batch++) {
    const [row] = (await db.execute(sql`with gone as (
      delete from ${table} where ctid = any(array(
        select ctid from ${table} where "day" < ${day}::date limit ${PURGE_ROWS}::int
      )) returning 1
    ) select count(*)::int as count from gone`)) as { count: number }[];
    if (row.count < PURGE_ROWS) return;
  }
};

/**
 * Deletes facts older than `retentionDays`, in batches that commit on their
 * own; what is left after a run goes in the next one. The first kept day moves
 * first and never back, so no report reads a day that is half gone.
 */
export const purgeAnalytics = async (
  db: ContentDatabase,
  { now = new Date(), retentionDays }: { now?: Date; retentionDays: number },
): Promise<{ keptFrom: string }> => {
  const [{ keptFrom }] = await db
    .insert(state)
    .values({
      id: ANALYTICS_STATE_ID.refresh,
      keptFrom: addAnalyticsDays(analyticsDayOf(now), -retentionDays),
    })
    .onConflictDoUpdate({
      set: { keptFrom: sql`greatest(${state.keptFrom}, excluded."keptFrom")` },
      target: state.id,
    })
    .returning({ keptFrom: sql<string>`${state.keptFrom}::text` });

  await purgeBefore(db, core_analytics_member_days, keptFrom);
  await purgeBefore(db, core_analytics_content_views, keptFrom);

  return { keptFrom };
};

/**
 * The daily `analytics-reconcile` job: purges, then checks every kept day
 * against the member days and marks the ones that drifted for the next refresh.
 */
export const runAnalyticsReconcile = async (
  c: Context<EnvVitNode>,
): Promise<void> => {
  const db = c.get("db");
  const now = new Date();

  await recordingFailure(db, "reconcile", async () => {
    const { keptFrom } = await purgeAnalytics(db, {
      now,
      retentionDays: c.get("core").analytics.retentionDays,
    });
    await markDriftedActiveDays(db, {
      end: addAnalyticsDays(analyticsDayOf(now), -1),
      start: keptFrom,
    });
    await saveState(db, "reconcile", {
      error: null,
      failedAt: null,
      refreshedAt: now,
    });
  });
};

/**
 * How current the daily totals are: `failed` when the last refresh or the last
 * daily check failed, `pending` while days wait to be built, `stale` when no
 * refresh finished for an hour. Server-only.
 */
export const loadAnalyticsStatus = async (
  db: ContentDatabase,
  now = new Date(),
): Promise<AnalyticsStatus> => {
  const [rows, { unbuilt }] = await Promise.all([
    db
      .select({
        failedAt: state.failedAt,
        id: state.id,
        refreshedAt: state.refreshedAt,
      })
      .from(state),
    loadActiveDayWork(db, now),
  ]);
  const refresh = rows.find(({ id }) => id === ANALYTICS_STATE_ID.refresh);

  return analyticsStatusOf({
    failedAt: rows.find(({ failedAt }) => failedAt)?.failedAt ?? null,
    now,
    refreshedAt: refresh?.refreshedAt ?? null,
    unbuilt,
  });
};

export const analyticsStatusOf = ({
  failedAt,
  now,
  refreshedAt,
  unbuilt,
}: {
  failedAt: Date | null;
  now: Date;
  refreshedAt: Date | null;
  unbuilt: number;
}): AnalyticsStatus => {
  const stateOf = (): AnalyticsStatus["state"] => {
    if (failedAt) return "failed";
    // Two finished days nobody built: no run ever came, so none is on its way.
    if (!refreshedAt) return unbuilt > 1 ? "stale" : "pending";
    if (now.getTime() - refreshedAt.getTime() > STALE_AFTER_MS) return "stale";

    return unbuilt > 0 ? "pending" : "ok";
  };

  return { refreshedAt: refreshedAt?.toISOString() ?? null, state: stateOf() };
};
