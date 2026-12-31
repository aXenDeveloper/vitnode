import type { Context } from "hono";

import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

import { translationReadyChannel } from "@/content/auto-translate/channel";
import { runWithConcurrency } from "@/lib/run-with-concurrency";

import type { RichTextDocument } from "../../content/rich-text/document";
import type { EnvVitNode } from "../../middlewares/global.middleware";
import type { AutoTranslateFieldSource } from "./targets";

import {
  applyAutoTranslateSegments,
  AutoTranslateSegmentsError,
} from "../../content/auto-translate/segments";
import { zodRichTextDocument } from "../../content/rich-text/document";
import {
  core_content_ai_translation_jobs,
  core_content_ai_translations,
} from "../../database/content-translations";
import {
  contentTranslationCompletedEvent,
  contentTranslationFailedEvent,
} from "../../events/content-translations";
import { isAiError } from "../ai/errors";
import { describeError } from "../error-details";
import { QueueDeferError } from "../queue";
import {
  CONTENT_TRANSLATE_AI_ACTION,
  contentTranslateAiAction,
} from "./action";
import {
  contentTranslationSpendUsd,
  fitsContentTranslationBudget,
} from "./budget";
import { translationScheduler } from "./scheduler";
import {
  decideAutoTranslateField,
  SKIPPED_JOB_BACKOFF_MS,
  MALFORMED_OUTPUT_BACKOFF_MS,
  MALFORMED_OUTPUT_REASONS,
} from "./service";
import { loadContentTranslationSettings } from "./settings";
import { autoTranslateTargetKey, loadAutoTranslateTargets } from "./targets";

type Job = typeof core_content_ai_translation_jobs.$inferSelect;

/** Long enough for one provider call and its checks, short enough to recover a dead worker. */
export const CONTENT_TRANSLATE_LEASE_MS = 3 * 60_000;
const WORKER_CONCURRENCY = 2;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const BUDGET_CODES = new Set(["AI_BUDGET_EXHAUSTED", "AI_DISABLED"]);

const CONFIG_CODES = new Set([
  "AI_ACTION_DISABLED",
  "AI_MODEL_INCOMPATIBLE",
  "AI_NOT_CONFIGURED",
  "AI_PRICING_MISSING",
]);

type Outcome =
  | { kind: "completed"; runId: null | number }
  | { kind: "defer"; status: "pending" | "waiting_budget"; until: Date }
  | {
      kind: "failed";
      reason: string;
      retryAt: Date;
      retrying: boolean;
      immediate?: boolean;
    }
  | { kind: "skipped"; reason: string; retryAt?: Date };

type Db = Context["var"]["db"];

/**
 * Claims a job for this worker: only a pending one whose time has come, or a
 * running one whose lease expired. A conditional update, so of two workers -
 * on any number of instances - exactly one wins. "Now" is the database's
 * clock, the one a new job's `availableAt` defaults to, so a job queued a
 * moment ago is never skipped for an app clock that runs behind.
 */
export const claimJob = async (
  db: Db,
  id: number,
  owner: string,
): Promise<Job | null> => {
  const now = new Date();
  const jobs = core_content_ai_translation_jobs;
  const [job] = await db
    .update(jobs)
    .set({
      attempts: sql`${jobs.attempts} + 1`,
      leaseExpiresAt: new Date(now.getTime() + CONTENT_TRANSLATE_LEASE_MS),
      leaseOwner: owner,
      status: "running",
    })
    .where(
      and(
        eq(jobs.id, id),
        or(
          and(
            inArray(jobs.status, ["pending", "waiting_budget"]),
            lte(jobs.availableAt, sql`now()`),
          ),
          and(eq(jobs.status, "running"), lte(jobs.leaseExpiresAt, sql`now()`)),
        ),
      ),
    )
    .returning();

  return job ?? null;
};

/** Writes the outcome only while this worker still holds the lease. */
export const finishJob = async (
  db: Db,
  job: Job,
  owner: string,
  outcome: Outcome,
): Promise<void> => {
  const now = new Date();
  const jobs = core_content_ai_translation_jobs;
  const values =
    outcome.kind === "completed"
      ? {
          availableAt: now,
          completedAt: now,
          reason: null,
          runId: outcome.runId,
          status: "completed" as const,
        }
      : outcome.kind === "defer"
        ? {
            attempts: sql`GREATEST(${jobs.attempts} - 1, 0)`,
            availableAt: outcome.until,
            status: outcome.status,
          }
        : outcome.kind === "failed"
          ? {
              availableAt: outcome.immediate ? sql`now()` : outcome.retryAt,
              reason: outcome.reason.slice(0, 40),
              status: outcome.retrying
                ? ("pending" as const)
                : ("failed" as const),
            }
          : {
              availableAt: outcome.retryAt ?? now,
              completedAt: now,
              reason: outcome.reason.slice(0, 40),
              status: "skipped" as const,
            };

  await db
    .update(jobs)
    .set({ ...values, leaseExpiresAt: null, leaseOwner: null })
    .where(and(eq(jobs.id, job.id), eq(jobs.leaseOwner, owner)));
};

const readCurrent = async (
  c: Context,
  job: Job,
): Promise<AutoTranslateFieldSource | null> => {
  const targets = await loadAutoTranslateTargets(
    c,
    [{ contentTypeId: job.contentTypeId, id: job.recordId }],
    { locale: job.targetLocale, persist: true },
  );

  return (
    targets
      .get(autoTranslateTargetKey(job.contentTypeId, job.recordId))
      ?.fields.get(job.field) ?? null
  );
};

const backoff = (attempts: number) =>
  new Date(Date.now() + Math.min(5 * MINUTE * 2 ** (attempts - 1), 6 * HOUR));

const failFor = (reason: string, ms: number): Outcome => ({
  kind: "failed",
  reason,
  retryAt: new Date(Date.now() + ms),
  retrying: false,
});

// Only the first attempt can use the fast path. Reclaiming the job checks
// the budget again and gives the second attempt a fresh lease.
const retryNow = (reason: string): Outcome => ({
  kind: "failed",
  reason,
  retryAt: new Date(),
  retrying: true,
  immediate: true,
});

const malformed = (job: Job, reason: string): Outcome =>
  job.attempts === 1 && job.maxAttempts > 1
    ? retryNow(reason)
    : failFor(reason, MALFORMED_OUTPUT_BACKOFF_MS);

const skipForLong = (reason: string): Outcome => ({
  kind: "skipped",
  reason,
  retryAt: new Date(Date.now() + SKIPPED_JOB_BACKOFF_MS),
});

const waitForBudget = (periodEnd: Date): Outcome => {
  const inAnHour = new Date(Date.now() + HOUR);

  return {
    kind: "defer",
    status: "waiting_budget",
    until: periodEnd < inAnHour ? periodEnd : inAnHour,
  };
};

const logUnexpected = async (
  c: Context<EnvVitNode>,
  job: Job,
  error: unknown,
): Promise<void> => {
  try {
    await c
      .get("log")
      .error(
        `[Content translation] Job ${job.id} failed unexpectedly: ${describeError(error)}`,
      );
  } catch {
    /* the claimed job still has to be finished */
  }
};

const translateJob = async (
  c: Context<EnvVitNode>,
  job: Job,
  slotRetry = 0,
): Promise<Outcome> => {
  const db = c.get("db");
  const settings = await loadContentTranslationSettings(c);
  if (!settings.enabled) return { kind: "skipped", reason: "disabled" };

  const field = await readCurrent(c, job);
  if (!field) return { kind: "skipped", reason: "not_found" };
  if (field.fingerprint !== job.sourceFingerprint) {
    return { kind: "skipped", reason: "stale" };
  }

  const [stored] = await db
    .select({ id: core_content_ai_translations.id })
    .from(core_content_ai_translations)
    .where(
      and(
        eq(core_content_ai_translations.targetKind, job.targetKind),
        eq(core_content_ai_translations.contentTypeId, job.contentTypeId),
        eq(core_content_ai_translations.recordId, job.recordId),
        eq(core_content_ai_translations.field, job.field),
        eq(
          core_content_ai_translations.sourceFingerprint,
          job.sourceFingerprint,
        ),
        eq(core_content_ai_translations.targetLocale, job.targetLocale),
      ),
    )
    .limit(1);
  if (stored) return { kind: "completed", runId: null };

  const decision = decideAutoTranslateField({
    field,
    locale: job.targetLocale,
    mode: job.mode,
    settings,
  });
  if (decision.state !== "missing") {
    return skipForLong(decision.reason ?? decision.state);
  }

  const sourceLocale =
    (field.detection.confident ? field.detection.locale : null) ??
    job.sourceLocaleHint;
  const input = {
    blocks: field.source.blocks,
    repair:
      job.reason !== null && MALFORMED_OUTPUT_REASONS.includes(job.reason),
    sourceLocale,
    targetLocale: job.targetLocale,
  };
  if (
    contentTranslateAiAction.measureInput &&
    contentTranslateAiAction.measureInput(input) >
      contentTranslateAiAction.defaults.maxInputCharacters
  ) {
    return skipForLong("too_long");
  }

  const ai = c.get("ai");
  const scheduler = translationScheduler(c.get("core"));
  const request = {
    action: CONTENT_TRANSLATE_AI_ACTION,
    // One per claim: a deferred job gets its attempt back and is called again.
    idempotencyKey: `content-translate:${String(job.id)}:${String(job.leaseOwner)}:${String(job.attempts)}`,
    input,
    resource: { id: job.recordId, type: job.contentTypeId },
    sourceFingerprint: job.sourceFingerprint,
  };

  try {
    const estimate = await ai.estimateAsSystem(request);
    if (estimate.maxUsd === null) {
      return failFor("AI_PRICING_MISSING", HOUR);
    }
    const { periodEnd, spentUsd } = await contentTranslationSpendUsd(c);
    if (
      !fitsContentTranslationBudget(
        settings.monthlyBudgetUsd,
        spentUsd,
        estimate.maxUsd,
      )
    ) {
      return waitForBudget(periodEnd);
    }

    const result = await ai.runAsSystem(request);
    scheduler.answered();
    let value: RichTextDocument | string;
    try {
      value = (
        typeof field.value === "string" ? z.string() : zodRichTextDocument
      ).parse(
        applyAutoTranslateSegments(
          field.value,
          field.source,
          result.output.segments,
        ),
      );
    } catch (error) {
      return malformed(
        job,
        error instanceof AutoTranslateSegmentsError
          ? "invalid_segments"
          : "invalid_document",
      );
    }

    const current = await readCurrent(c, job);
    if (!current) return { kind: "skipped", reason: "not_found" };

    await db
      .insert(core_content_ai_translations)
      .values({
        contentTypeId: job.contentTypeId,
        field: job.field,
        modelId: result.usage.modelId,
        promptVersion: contentTranslateAiAction.promptVersion,
        recordId: job.recordId,
        runId: result.runId,
        sourceFingerprint: job.sourceFingerprint,
        sourceLocale,
        targetKind: job.targetKind,
        targetLocale: job.targetLocale,
        value,
        supersededAt:
          current.fingerprint === job.sourceFingerprint ? null : new Date(),
      })
      .onConflictDoNothing();

    return { kind: "completed", runId: result.runId };
  } catch (error) {
    if (error instanceof QueueDeferError) throw error;
    const code = isAiError(error) ? error.code : "AI_FAILED";
    if (BUDGET_CODES.has(code)) {
      const { periodEnd } = await contentTranslationSpendUsd(c);
      return waitForBudget(periodEnd);
    }
    // Another instance or system action may hold a slot. Retry only
    // pre-call refusals, checking visibility and budget again after the wait.
    const delay = [200, 400, 800, 1600, 2000, 3000][slotRetry];
    if (code === "AI_CONCURRENCY_LIMITED" && delay !== undefined) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return await translateJob(c, job, slotRetry + 1);
    }
    if (code === "AI_RATE_LIMITED") {
      return {
        kind: "defer",
        status: "pending",
        until: scheduler.hold(MINUTE),
      };
    }
    if (code === "AI_CONCURRENCY_LIMITED") {
      return {
        kind: "defer",
        status: "pending",
        until: new Date(Date.now() + 1000),
      };
    }
    if (CONFIG_CODES.has(code)) {
      return failFor(code, HOUR);
    }
    if (code === "AI_INPUT_TOO_LARGE") {
      return skipForLong("too_long");
    }
    if (code === "AI_INVALID_OUTPUT") {
      return malformed(job, code);
    }

    if (isAiError(error) && error.quotaWaitMs !== null) {
      return {
        kind: "defer",
        status: "pending",
        until: scheduler.pause(error.quotaWaitMs),
      };
    }

    // Timeouts may still be billed. Only retry an explicit refusal here.
    if (
      job.attempts === 1 &&
      job.maxAttempts > 1 &&
      isAiError(error) &&
      error.providerBusy
    ) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      return retryNow(code);
    }

    // The AI runner logs its own failures.
    if (!isAiError(error)) await logUnexpected(c, job, error);

    const retrying = job.attempts < job.maxAttempts;

    return {
      kind: "failed",
      reason: code,
      retryAt: retrying
        ? backoff(job.attempts)
        : new Date(Date.now() + 24 * HOUR),
      retrying,
    };
  }
};

const emitOutcome = async (c: Context, job: Job, outcome: Outcome) => {
  const target = {
    contentTypeId: job.contentTypeId,
    field: job.field,
    recordId: job.recordId,
    targetLocale: job.targetLocale,
  };
  const events = c.get("events");
  if (outcome.kind === "completed") {
    if (job.requestedBy !== null) {
      c.get("realtime")?.sendToUser(job.requestedBy, translationReadyChannel, {
        locale: job.targetLocale,
      });
    }
    await events.emit(contentTranslationCompletedEvent, {
      ...target,
      latencyMs: Math.max(0, Date.now() - job.requestedAt.getTime()),
      runId: outcome.runId,
    });
  } else if (outcome.kind !== "defer") {
    await events.emit(contentTranslationFailedEvent, {
      ...target,
      reason: outcome.reason,
      retrying: outcome.kind === "failed" && outcome.retrying,
    });
  }
};

/**
 * Runs queued translation jobs, a couple at a time. Each job is claimed under
 * a lease, re-checked against the current source before and after the model
 * call, and finished only by the worker that still owns it. Jobs that wait for
 * the budget, the provider's quota or a free AI slot put the whole queue task
 * off without spending an attempt; they are retried from their stored state. Server-only.
 *
 * @throws {QueueDeferError} When a job is waiting, so the queue runs the task
 * again once the earliest one is due.
 */
export const processAutoTranslateJobs = async (
  c: Context<EnvVitNode>,
  jobIds: readonly number[],
  manual = false,
): Promise<void> => {
  const db = c.get("db");
  const owner = crypto.randomUUID();
  const aiSettings = await c.get("ai").ledger().loadSettings();
  const concurrency = Math.max(
    1,
    Math.min(WORKER_CONCURRENCY, aiSettings.systemConcurrency),
  );
  const waits: Date[] = [];
  const scheduler = translationScheduler(c.get("core"));
  const processJob = async (id: number): Promise<void> => {
    const job = await claimJob(db, id, owner);
    if (!job) {
      const [waiting] = await db
        .select({
          availableAt: core_content_ai_translation_jobs.availableAt,
          leaseExpiresAt: core_content_ai_translation_jobs.leaseExpiresAt,
          status: core_content_ai_translation_jobs.status,
        })
        .from(core_content_ai_translation_jobs)
        .where(eq(core_content_ai_translation_jobs.id, id));
      const dueAt =
        waiting?.status === "pending" || waiting?.status === "waiting_budget"
          ? waiting.availableAt
          : waiting?.status === "running"
            ? waiting.leaseExpiresAt
            : undefined;
      if (dueAt !== undefined) {
        waits.push(
          new Date(Math.max(dueAt?.getTime() ?? 0, Date.now() + 1000)),
        );
      }
      return;
    }
    let outcome: Outcome;
    try {
      outcome = await translateJob(c, job);
    } catch (error) {
      await logUnexpected(c, job, error);
      outcome = {
        kind: "failed",
        reason: error instanceof Error ? error.name : "error",
        retryAt: backoff(job.attempts),
        retrying: job.attempts < job.maxAttempts,
      };
    }
    await finishJob(db, job, owner, outcome);
    await emitOutcome(c, job, outcome);
    if (outcome.kind === "defer") waits.push(outcome.until);
    if (outcome.kind === "failed" && outcome.retrying) {
      if (outcome.immediate) {
        // Reclaim so the retry has its own attempt, budget check and lease.
        await processJob(id);
        return;
      }
      waits.push(outcome.retryAt);
    }
  };
  await runWithConcurrency(
    jobIds,
    concurrency,
    async id => {
      await scheduler.run(
        Math.max(1, aiSettings.systemConcurrency),
        manual,
        async () => await processJob(id),
      );
    },
    "stop-on-error",
  );

  if (waits.length > 0) {
    const until = new Date(Math.min(...waits.map(date => date.getTime())));
    throw new QueueDeferError(until, "Translation jobs are waiting");
  }
};
