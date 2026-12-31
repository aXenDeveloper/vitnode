import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import type { QueueTaskConfig } from "@/lib/queue";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_queue } from "@/database/queue";
import { resolveQueueTaskOutcome } from "@/lib/api/resolve-queue-task-outcome";
import { AUDIT_SYSTEM_ACTOR, withAuditContext } from "@/lib/audit/context";
import { cacheStore } from "@/lib/cache";
import { describeError } from "@/lib/error-details";
import { parseJsonWire } from "@/lib/json-wire";
import { QueueDeferError } from "@/lib/queue";
import { hasNoRequest } from "@/lib/request-scope";
import { runWithConcurrency } from "@/lib/run-with-concurrency";

import { normalizeProgress, queueProgressKey } from "./progress";

const QUEUE_BATCH_SIZE = 25;
const QUEUE_CONCURRENCY = 5;
const QUEUE_LOCK_KEY = "queue:process";
const QUEUE_LOCK_TTL_SECONDS = 55;
const QUEUE_DRAIN_BUDGET_MS = 45_000;
const DEFAULT_QUEUE_LEASE_SECONDS = 600;

export const CONTENT_TRANSLATE_QUEUE = "content-translation";
const DEDICATED_QUEUES = ["ai", CONTENT_TRANSLATE_QUEUE] as const;

interface ProcessQueueOptions {
  batchSize?: number;
  /** How many tasks of one batch run at the same time. */
  concurrency?: number;
  lockKey?: string;
  /** Stop after this many batches even when more tasks are waiting. */
  maxBatches?: number;
  queues?: string[];
}

const recoverAbandonedQueueTasks = async (
  c: Context<EnvVitNode>,
  now: Date,
): Promise<void> => {
  const db = c.get("db");
  const leases = new Map(
    c
      .get("core")
      .queue.map(task => [`${task.pluginId}:${task.name}`, task] as const),
  );
  const overrides = [...leases.values()].filter(
    task =>
      task.leaseSeconds !== undefined &&
      task.leaseSeconds !== DEFAULT_QUEUE_LEASE_SECONDS,
  );
  const shortest = Math.min(
    DEFAULT_QUEUE_LEASE_SECONDS,
    ...overrides.map(task => task.leaseSeconds ?? DEFAULT_QUEUE_LEASE_SECONDS),
  );
  // Filter before LIMIT so a page of long leases cannot hide expired tasks.
  const cutoff = (seconds = DEFAULT_QUEUE_LEASE_SECONDS) =>
    new Date(now.getTime() - seconds * 1000);
  const expiry = overrides.length
    ? or(
        and(
          lte(core_queue.reservedAt, cutoff()),
          ...overrides.map(task =>
            or(
              ne(core_queue.pluginId, task.pluginId),
              ne(core_queue.name, task.name),
            ),
          ),
        ),
        ...overrides.map(task =>
          and(
            eq(core_queue.pluginId, task.pluginId),
            eq(core_queue.name, task.name),
            lte(core_queue.reservedAt, cutoff(task.leaseSeconds)),
          ),
        ),
      )
    : undefined;

  const stuck = await db
    .select({
      attempts: core_queue.attempts,
      id: core_queue.id,
      maxAttempts: core_queue.maxAttempts,
      reservedAt: core_queue.reservedAt,
    })
    .from(core_queue)
    .where(
      and(
        eq(core_queue.status, "processing"),
        lt(core_queue.reservedAt, cutoff(shortest)),
        expiry,
      ),
    )
    .limit(100);

  for (const [exhausted, tasks] of Map.groupBy(
    stuck,
    task => task.attempts >= task.maxAttempts,
  )) {
    const reservations = tasks.flatMap(({ id, reservedAt }) =>
      reservedAt
        ? [and(eq(core_queue.id, id), eq(core_queue.reservedAt, reservedAt))]
        : [],
    );
    if (!reservations.length) continue;
    // Two updates at most, in the background.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await db
      .update(core_queue)
      .set({
        completedAt: exhausted ? now : null,
        lastError: "Abandoned: the worker did not finish within its lease",
        reservedAt: null,
        status: exhausted ? "failed" : "pending",
      })
      .where(and(eq(core_queue.status, "processing"), or(...reservations)));
  }
};

type QueueRow = typeof core_queue.$inferSelect;

const isPayloadObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const claimQueueTasks = async (
  c: Context<EnvVitNode>,
  where: SQL | undefined,
  now: Date,
  batchSize = QUEUE_BATCH_SIZE,
): Promise<QueueRow[]> =>
  await c.get("db").transaction(async tx => {
    const rows = await tx
      .select({ id: core_queue.id })
      .from(core_queue)
      .where(
        and(
          eq(core_queue.status, "pending"),
          lte(core_queue.availableAt, now),
          where,
        ),
      )
      .orderBy(desc(core_queue.priority), asc(core_queue.id))
      .limit(batchSize)
      .for("update", { skipLocked: true });

    if (rows.length === 0) return [];

    return await tx
      .update(core_queue)
      .set({
        status: "processing",
        reservedAt: now,
        attempts: sql`${core_queue.attempts} + 1`,
      })
      .where(
        inArray(
          core_queue.id,
          rows.map(row => row.id),
        ),
      )
      .returning();
  });

interface QueueTaskResult {
  availableAt: Date;
  completedAt: Date | null;
  deferred: boolean;
  lastError: null | string;
  status: QueueRow["status"];
}

const runQueueTask = async (
  c: Context<EnvVitNode>,
  task: QueueRow,
  handlerMap: Map<string, QueueTaskConfig>,
): Promise<QueueTaskResult> => {
  const key = `${task.pluginId}:${task.name}`;
  const registered = handlerMap.get(key);
  let error: null | string = null;

  if (!registered) {
    error = `No handler registered for queue task "${key}"`;
    await c.get("log").warn(error);
  } else {
    try {
      const parsed = await parseJsonWire(
        registered.payload,
        task.payload,
        "payload",
      );
      const payload = parsed.success ? parsed.data : null;
      if (!isPayloadObject(payload)) {
        const lastError = `Invalid payload: ${
          parsed.success
            ? "the schema's output is not an object"
            : parsed.reason
        }`;
        await c
          .get("log")
          .warn(`Queue task "${key}" (#${String(task.id)}): ${lastError}`);

        return {
          availableAt: task.availableAt,
          completedAt: new Date(),
          deferred: false,
          lastError,
          status: "failed",
        };
      }

      // A task runs as the system, whichever request happened to drain it.
      await withAuditContext(
        c,
        {
          actor: AUDIT_SYSTEM_ACTOR,
          area: "system",
          metadata: { queueTask: key, trigger: "queue_task" },
        },
        async () => {
          let previous = -1;
          await registered.handler(c, payload, async value => {
            const percent = normalizeProgress(value);
            if (percent === null || percent <= previous || !task.reservedAt)
              return;
            previous = percent;
            await cacheStore(c).setSystem(
              queueProgressKey(task.id, task.reservedAt),
              percent,
              registered.leaseSeconds ?? DEFAULT_QUEUE_LEASE_SECONDS,
            );
          });
        },
      );
    } catch (err) {
      if (err instanceof QueueDeferError) {
        return {
          availableAt: err.until,
          completedAt: null,
          deferred: true,
          lastError: err.message,
          status: "pending",
        };
      }
      error = describeError(err);
      await c.get("log").error(`Queue task "${key}" failed: ${error}`);
    }
  }

  const outcome = resolveQueueTaskOutcome({
    attempts: task.attempts,
    maxAttempts: task.maxAttempts,
    error,
  });

  return {
    availableAt: outcome.availableAt ?? task.availableAt,
    completedAt: outcome.completedAt ?? null,
    deferred: false,
    lastError: outcome.lastError,
    status: outcome.status,
  };
};

// Saved as each task finishes, not once the batch is done: a finished task
// waiting on a slow sibling could outlive its lease and be run again. Fenced
// by the claim, so a task the recovery loop already reclaimed is left alone.
const saveQueueTaskResult = async (
  c: Context<EnvVitNode>,
  task: QueueRow,
  result: QueueTaskResult,
): Promise<void> => {
  await c
    .get("db")
    .update(core_queue)
    .set({
      ...(task.pluginId === "@vitnode/core" &&
      task.name === "send-email" &&
      result.status === "completed"
        ? { payload: {} }
        : {}),
      attempts: result.deferred
        ? sql`GREATEST(${core_queue.attempts} - 1, 0)`
        : undefined,
      availableAt: result.availableAt,
      completedAt: result.completedAt,
      lastError: result.lastError,
      reservedAt: null,
      status: result.status,
    })
    .where(
      and(
        eq(core_queue.id, task.id),
        eq(core_queue.status, "processing"),
        task.reservedAt
          ? eq(core_queue.reservedAt, task.reservedAt)
          : undefined,
      ),
    );
};

const runClaimedQueueTasks = async (
  c: Context<EnvVitNode>,
  claimed: QueueRow[],
  concurrency = QUEUE_CONCURRENCY,
): Promise<void> => {
  if (claimed.length === 0) return;

  const handlerMap = new Map(
    c.get("core").queue.map(task => [`${task.pluginId}:${task.name}`, task]),
  );
  await runWithConcurrency(claimed, Math.max(1, concurrency), async task => {
    await saveQueueTaskResult(c, task, await runQueueTask(c, task, handlerMap));
  });
};

/**
 * Runs just-dispatched tasks now instead of on the next worker tick. Does
 * nothing in a script (`withServerContext`), which never consumes the queue:
 * the tasks wait for the app's worker.
 */
export const processQueueTasksByIds = async (
  c: Context<EnvVitNode>,
  ids: number[],
): Promise<void> => {
  if (ids.length === 0 || hasNoRequest(c)) return;

  const claimed = await claimQueueTasks(
    c,
    inArray(core_queue.id, ids),
    new Date(),
  );
  await runClaimedQueueTasks(c, claimed);
};

export const processQueueTasks = async (
  c: Context<EnvVitNode>,
  {
    batchSize = QUEUE_BATCH_SIZE,
    concurrency = QUEUE_CONCURRENCY,
    lockKey = QUEUE_LOCK_KEY,
    maxBatches = Number.POSITIVE_INFINITY,
    queues,
  }: ProcessQueueOptions = {},
): Promise<void> => {
  const gotLock = await cacheStore(c).acquireLock(
    lockKey,
    QUEUE_LOCK_TTL_SECONDS,
  );
  if (!gotLock) return;
  const lockedAt = Date.now();

  try {
    await recoverAbandonedQueueTasks(c, new Date());

    const queueFilter = queues
      ? inArray(core_queue.queue, queues)
      : notInArray(core_queue.queue, [...DEDICATED_QUEUES]);

    // Keep claiming until the queue is empty, but never start a batch after
    // the drain budget: that leaves the rest of the lock TTL for the batch in
    // flight, so the lock is still ours whenever we claim. A batch that runs
    // past the TTL is still safe - claims use `FOR UPDATE SKIP LOCKED`.
    for (
      let batch = 0;
      batch < maxBatches && Date.now() - lockedAt < QUEUE_DRAIN_BUDGET_MS;
      batch++
    ) {
      const claimed = await claimQueueTasks(
        c,
        queueFilter,
        new Date(),
        batchSize,
      );
      if (claimed.length === 0) break;

      await runClaimedQueueTasks(c, claimed, concurrency);
    }
  } finally {
    // Past the TTL the key may already belong to another instance's run.
    if (Date.now() - lockedAt < QUEUE_LOCK_TTL_SECONDS * 1000) {
      await cacheStore(c).releaseLock(lockKey);
    }
  }
};

const QUEUE_RETENTION_BATCH_SIZE = 1000;
const QUEUE_RETENTION_MAX_BATCHES = 100;
const QUEUE_CLEAN_MAX_BATCHES = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const QUEUE_CLEAN_SCOPES = ["failed", "finished"] as const;

/** `failed` removes failed tasks; `finished` removes completed, failed and cancelled ones. */
export type QueueCleanScope = (typeof QUEUE_CLEAN_SCOPES)[number];

const QUEUE_CLEAN_STATUSES: Record<
  QueueCleanScope,
  ("cancelled" | "completed" | "failed")[]
> = {
  failed: ["failed"],
  finished: ["completed", "failed", "cancelled"],
};

const deleteFinishedQueueTasks = async (
  db: EnvVitNode["Variables"]["db"],
  {
    finishedBefore,
    maxBatches,
    scope,
  }: { finishedBefore?: Date; maxBatches: number; scope: QueueCleanScope },
): Promise<number> => {
  const where = and(
    inArray(core_queue.status, QUEUE_CLEAN_STATUSES[scope]),
    finishedBefore ? lt(core_queue.completedAt, finishedBefore) : undefined,
  );
  let deleted = 0;

  for (let batch = 0; batch < maxBatches; batch++) {
    const rows = await db
      .delete(core_queue)
      .where(
        and(
          where,
          inArray(
            core_queue.id,
            db
              .select({ id: core_queue.id })
              .from(core_queue)
              .where(where)
              .limit(QUEUE_RETENTION_BATCH_SIZE),
          ),
        ),
      )
      .returning({ id: core_queue.id });

    deleted += rows.length;
    if (rows.length < QUEUE_RETENTION_BATCH_SIZE) break;
  }

  return deleted;
};

/**
 * Remove finished tasks older than `queue.retentionDays`, a bounded batch at a
 * time so one hourly run never holds a long lock on a large queue table. A
 * retention of `0` keeps every task.
 */
export const deleteExpiredQueueTasks = async (
  c: Context<EnvVitNode>,
): Promise<void> => {
  const retentionDays = c.get("core").queueRetentionDays;
  if (retentionDays === 0) return;

  await deleteFinishedQueueTasks(c.get("db"), {
    finishedBefore: new Date(Date.now() - retentionDays * DAY_MS),
    maxBatches: QUEUE_RETENTION_MAX_BATCHES,
    scope: "finished",
  });
};

/**
 * Remove every finished task in `scope` now, whatever its age, and return how
 * many were deleted. Pending and processing tasks are never touched.
 */
export const cleanQueueTasks = async (
  c: Context<EnvVitNode>,
  scope: QueueCleanScope,
): Promise<number> =>
  await deleteFinishedQueueTasks(c.get("db"), {
    maxBatches: QUEUE_CLEAN_MAX_BATCHES,
    scope,
  });
