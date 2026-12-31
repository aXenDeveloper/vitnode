import type { Context } from "hono";

import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { createHash } from "node:crypto";

import { filesAltUpdatedEvent } from "@/events/files";
import { describeError } from "@/lib/error-details";
import { runWithConcurrency } from "@/lib/run-with-concurrency";

import type { EnvVitNode } from "../../middlewares/global.middleware";
import type { AiSettingsSnapshot } from "./ledger";

import { core_ai_runs, core_ai_settings } from "../../database/ai";
import {
  core_files,
  core_files_alt,
  core_files_alt_analysis,
  core_files_alt_state,
} from "../../database/files";
import { core_languages } from "../../database/languages";
import { altGenerateQueueTask } from "../../modules/ai/tasks/alt-generate.task";
import { QueueDeferError } from "../queue";
import {
  ALT_BASE_LANGUAGE,
  ALT_GENERATE_AI_ACTION,
  ALT_IMAGE_MEDIA_TYPES,
  ALT_TRANSLATE_AI_ACTION,
} from "./alt-actions";
import { isAiError } from "./errors";
import { periodContaining } from "./periods";

export const ALT_QUEUE = "ai";
export const ALT_MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const ALT_MAX_EDGE_PX = 1024;
const ALT_SCAN_WINDOW = 200;

type AltStatus = (typeof core_files_alt_state.$inferInsert)["status"];

type Db = Context["var"]["db"];

const isAltImage = (mimeType: null | string): boolean =>
  (ALT_IMAGE_MEDIA_TYPES as readonly string[]).includes(mimeType ?? "");

export const altDedupeKey = (fileId: number) => `alt:${fileId}`;

const setAltState = async (
  db: Db,
  fileId: number,
  status: AltStatus,
  lastError: null | string = null,
) => {
  await db
    .insert(core_files_alt_state)
    .values({ fileId, lastError, status })
    .onConflictDoUpdate({
      set: { lastError, status, updatedAt: new Date() },
      target: core_files_alt_state.fileId,
    });
};

export const altLanguages = async (db: Db): Promise<string[]> => {
  const rows = await db
    .select({ code: core_languages.code })
    .from(core_languages)
    .orderBy(asc(core_languages.code));

  return rows.map(row => row.code);
};

export const missingAltLanguages = (
  rows: {
    fileFingerprint: null | string;
    languageCode: string;
    origin: string;
  }[],
  languages: string[],
  fingerprint: null | string,
): string[] =>
  languages.filter(code => {
    const row = rows.find(entry => entry.languageCode === code);
    if (!row) return true;
    if (row.origin === "human") return false;

    return fingerprint !== null && row.fileFingerprint !== fingerprint;
  });

export const enqueueAltGeneration = async (
  c: Context,
  fileId: number,
): Promise<boolean> => {
  const { deduplicated } = await c
    .get("queue")
    .dispatch(
      altGenerateQueueTask,
      { fileId },
      { dedupeKey: altDedupeKey(fileId), maxAttempts: 3, queue: ALT_QUEUE },
    );
  if (!deduplicated) await setAltState(c.get("db"), fileId, "pending");

  return !deduplicated;
};

const enqueueAltWhenEnabled = async (c: Context, fileId: number) => {
  const settings = await c.get("ai").ledger().loadSettings();
  if (!settings.enabled || !settings.altEnabled) return;
  await enqueueAltGeneration(c, fileId);
};

export const enqueueAltAfterUpload = async (
  c: Context,
  file: { id: number; mimeType: null | string },
): Promise<void> => {
  if (!isAltImage(file.mimeType)) return;
  try {
    await enqueueAltWhenEnabled(c, file.id);
  } catch (error) {
    // The upload stands: the hourly scan finds the image again.
    try {
      await c
        .get("log")
        .warn(
          `[AI] Could not queue alt text for file ${file.id}: ${describeError(error)}`,
        );
    } catch {
      // The logger writes to the same database; nothing more to do.
    }
  }
};

export const detectMissingAlt = async (
  c: Context<EnvVitNode>,
): Promise<{ enqueued: number; scanned: number }> => {
  const db = c.get("db");
  const ledger = c.get("ai").ledger();
  const settings = await ledger.loadSettings();
  if (!settings.enabled || !settings.altEnabled) {
    return { enqueued: 0, scanned: 0 };
  }

  const [row] = await db
    .select({ cursor: core_ai_settings.altScanCursor })
    .from(core_ai_settings)
    .where(eq(core_ai_settings.id, 1));
  const cursor = row?.cursor ?? 0;
  const languages = await altLanguages(db);
  if (languages.length === 0) return { enqueued: 0, scanned: 0 };

  const files = await db
    .select({
      fingerprint: core_files.fingerprint,
      id: core_files.id,
    })
    .from(core_files)
    .where(
      and(
        gt(core_files.id, cursor),
        eq(core_files.altPolicy, "automatic"),
        inArray(core_files.mimeType, [...ALT_IMAGE_MEDIA_TYPES]),
      ),
    )
    .orderBy(asc(core_files.id))
    .limit(ALT_SCAN_WINDOW);

  const ids = files.map(file => file.id);
  const states =
    ids.length === 0
      ? []
      : await db
          .select({
            fileId: core_files_alt_state.fileId,
            status: core_files_alt_state.status,
            updatedAt: core_files_alt_state.updatedAt,
          })
          .from(core_files_alt_state)
          .where(inArray(core_files_alt_state.fileId, ids));
  const backOff = new Set(
    states
      .filter(
        state =>
          (state.status === "failed" || state.status === "skipped") &&
          Date.now() - state.updatedAt.getTime() < ALT_RETRY_AFTER_MS,
      )
      .map(state => state.fileId),
  );

  const rows =
    ids.length === 0
      ? []
      : await db
          .select({
            fileFingerprint: core_files_alt.fileFingerprint,
            fileId: core_files_alt.fileId,
            languageCode: core_files_alt.languageCode,
            origin: core_files_alt.origin,
          })
          .from(core_files_alt)
          .where(inArray(core_files_alt.fileId, ids));

  const byFile = Map.groupBy(rows, row => row.fileId);
  let enqueued = 0;
  let lastId = cursor;
  for (const file of files) {
    if (enqueued >= settings.altBatchSize) break;
    lastId = file.id;
    if (backOff.has(file.id)) continue;
    const missing = missingAltLanguages(
      byFile.get(file.id) ?? [],
      languages,
      file.fingerprint,
    );
    if (missing.length === 0) continue;
    // One by one: the batch size counts only the images that were really queued.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    if (await enqueueAltGeneration(c, file.id)) enqueued += 1;
  }

  const nextCursor =
    files.length < ALT_SCAN_WINDOW && enqueued < settings.altBatchSize
      ? 0
      : lastId;
  await db
    .update(core_ai_settings)
    .set({
      altScanCursor: nextCursor,
      altScanStartedAt: cursor === 0 ? new Date() : undefined,
    })
    .where(eq(core_ai_settings.id, 1));

  return { enqueued, scanned: files.length };
};

const prepareImage = async (
  c: Context,
  file: { key: string; mimeType: null | string },
): Promise<null | {
  bytes: Uint8Array;
  fingerprint: string;
  mediaType: (typeof ALT_IMAGE_MEDIA_TYPES)[number];
}> => {
  const original = await c
    .get("storage")
    .readBytes(file.key, ALT_MAX_SOURCE_BYTES);
  if (!original) return null;
  const fingerprint = createHash("sha256").update(original).digest("hex");
  const mediaType = file.mimeType as (typeof ALT_IMAGE_MEDIA_TYPES)[number];

  try {
    const { default: sharp } = await import("sharp");
    const resized = await sharp(original, { animated: false })
      .resize(ALT_MAX_EDGE_PX, ALT_MAX_EDGE_PX, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();

    return { bytes: resized, fingerprint, mediaType: "image/webp" };
  } catch {
    return { bytes: original, fingerprint, mediaType };
  }
};

export const writeAiAlt = async (
  db: Db,
  {
    fileId,
    fingerprint,
    languageCode,
    runId,
    text,
  }: {
    fileId: number;
    fingerprint: string;
    languageCode: string;
    runId: null | number;
    text: string;
  },
): Promise<boolean> => {
  const result = await db.execute<{ id: number }>(sql`
    INSERT INTO ${core_files_alt}
      ("fileId", "languageCode", "text", "origin", "fileFingerprint", "runId", "updatedAt")
    SELECT ${fileId}, ${languageCode}, ${text}, 'ai', ${fingerprint}, ${runId}, now()
    WHERE EXISTS (
      SELECT 1 FROM ${core_files}
      WHERE ${core_files.id} = ${fileId}
        AND ${core_files.fingerprint} = ${fingerprint}
        AND ${core_files.altPolicy} = 'automatic'
    )
    ON CONFLICT ("fileId", "languageCode") DO UPDATE SET
      "text" = excluded."text",
      "fileFingerprint" = excluded."fileFingerprint",
      "runId" = excluded."runId",
      "updatedAt" = now()
    WHERE ${core_files_alt}."origin" = 'ai'
      AND ${core_files_alt}."fileFingerprint" IS DISTINCT FROM excluded."fileFingerprint"
    RETURNING "id"
  `);

  return result.length > 0;
};

const deferForBudget = async (
  db: Db,
  fileId: number,
  settings: AiSettingsSnapshot,
): Promise<never> => {
  await setAltState(db, fileId, "waiting_budget");
  const nextPeriod = periodContaining(
    new Date(),
    "month",
    settings.timeZone,
  ).end;
  const inAnHour = new Date(Date.now() + 3_600_000);
  throw new QueueDeferError(
    nextPeriod < inAnHour ? nextPeriod : inAnHour,
    "Waiting for the AI budget",
  );
};

const BUDGET_CODES = new Set(["AI_BUDGET_EXHAUSTED", "AI_DISABLED"]);
const CONFIG_CODES = new Set([
  "AI_ACTION_DISABLED",
  "AI_MODEL_INCOMPATIBLE",
  "AI_NOT_CONFIGURED",
  "AI_PRICING_MISSING",
]);

export const ALT_RETRY_AFTER_MS = 24 * 3_600_000;
const ALT_TRANSLATE_CONCURRENCY = 2;

export const processAltForFile = async (
  c: Context<EnvVitNode>,
  fileId: number,
): Promise<{ written: string[] }> => {
  const db = c.get("db");
  const settings = await c.get("ai").ledger().loadSettings();
  if (!settings.enabled || !settings.altEnabled) {
    await deferForBudget(db, fileId, settings);
  }

  const [file] = await db
    .select({
      altPolicy: core_files.altPolicy,
      fingerprint: core_files.fingerprint,
      id: core_files.id,
      key: core_files.key,
      mimeType: core_files.mimeType,
    })
    .from(core_files)
    .where(eq(core_files.id, fileId));
  if (!file) return { written: [] };
  if (file.altPolicy !== "automatic" || !isAltImage(file.mimeType)) {
    await setAltState(db, fileId, "skipped");

    return { written: [] };
  }

  const [languages, existing] = await Promise.all([
    altLanguages(db),
    db
      .select({
        fileFingerprint: core_files_alt.fileFingerprint,
        languageCode: core_files_alt.languageCode,
        origin: core_files_alt.origin,
      })
      .from(core_files_alt)
      .where(eq(core_files_alt.fileId, fileId)),
  ]);
  if (missingAltLanguages(existing, languages, file.fingerprint).length === 0) {
    await setAltState(db, fileId, "completed");

    return { written: [] };
  }

  const image = await prepareImage(c, file);
  if (!image) {
    await setAltState(
      db,
      fileId,
      "skipped",
      "The file could not be read or is too large",
    );

    return { written: [] };
  }
  if (file.fingerprint !== image.fingerprint) {
    await db
      .update(core_files)
      .set({ fingerprint: image.fingerprint })
      .where(eq(core_files.id, fileId));
  }
  const fingerprint = image.fingerprint;
  const missing = missingAltLanguages(existing, languages, fingerprint);

  let [analysis] = await db
    .select()
    .from(core_files_alt_analysis)
    .where(
      and(
        eq(core_files_alt_analysis.fileId, fileId),
        eq(core_files_alt_analysis.fileFingerprint, fingerprint),
      ),
    );

  try {
    if (!analysis) {
      const [inFlight] = await db
        .select({ id: core_ai_runs.id })
        .from(core_ai_runs)
        .where(
          and(
            eq(core_ai_runs.actionKey, ALT_GENERATE_AI_ACTION),
            eq(core_ai_runs.resourceId, String(fileId)),
            eq(core_ai_runs.sourceFingerprint, fingerprint),
            eq(core_ai_runs.settlement, "pending"),
            gt(core_ai_runs.leaseExpiresAt, new Date()),
          ),
        )
        .limit(1);
      if (inFlight) {
        throw new QueueDeferError(
          new Date(Date.now() + 5 * 60_000),
          "The image is already being described",
        );
      }

      const result = await c.get("ai").runAsSystem({
        action: ALT_GENERATE_AI_ACTION,
        input: { image: image.bytes, mediaType: image.mediaType },
        resource: { id: fileId, type: "core.file" },
        sourceFingerprint: fingerprint,
      });
      [analysis] = await db
        .insert(core_files_alt_analysis)
        .values({
          description: result.output,
          fileFingerprint: fingerprint,
          fileId,
          runId: result.runId,
        })
        .onConflictDoUpdate({
          set: { description: result.output, runId: result.runId },
          target: [
            core_files_alt_analysis.fileId,
            core_files_alt_analysis.fileFingerprint,
          ],
        })
        .returning();
    }

    const describeIn = async (languageCode: string): Promise<boolean> => {
      let text = analysis.description;
      let runId = analysis.runId;
      if (languageCode !== ALT_BASE_LANGUAGE) {
        const translated = await c.get("ai").runAsSystem({
          action: ALT_TRANSLATE_AI_ACTION,
          input: { text: analysis.description, to: languageCode },
          resource: { id: fileId, type: "core.file" },
          sourceFingerprint: fingerprint,
        });
        text = translated.output;
        runId = translated.runId;
      }
      if (
        !(await writeAiAlt(db, {
          fileId,
          fingerprint,
          languageCode,
          runId,
          text,
        }))
      ) {
        return false;
      }
      await c
        .get("events")
        ?.emit(filesAltUpdatedEvent, {
          fileId,
          languageCodes: [languageCode],
          origin: "ai",
        })
        .catch(() => undefined);

      return true;
    };

    // A few translations at once. Each run still reserves its budget under
    // row locks, so concurrency can't overspend; staying within
    // `systemConcurrency` keeps the runs from tripping the throttle. The first
    // failure stops new languages from starting.
    const writtenCodes = new Set<string>();
    const limit = Math.min(
      ALT_TRANSLATE_CONCURRENCY,
      Math.max(1, settings.systemConcurrency),
    );
    await runWithConcurrency(
      missing,
      limit,
      async code => {
        if (await describeIn(code)) writtenCodes.add(code);
      },
      "stop-on-error",
    );
    const written = missing.filter(code => writtenCodes.has(code));

    await setAltState(db, fileId, "completed");

    return { written };
  } catch (error) {
    if (isAiError(error) && BUDGET_CODES.has(error.code)) {
      return await deferForBudget(db, fileId, settings);
    }
    if (error instanceof QueueDeferError) throw error;
    if (
      isAiError(error) &&
      (error.code === "AI_CONCURRENCY_LIMITED" ||
        error.code === "AI_RATE_LIMITED")
    ) {
      // Every system slot is busy, or this minute's background runs are used
      // up: wait instead of failing the file.
      throw new QueueDeferError(
        new Date(Date.now() + 60_000),
        "Waiting for a free AI slot",
      );
    }
    if (isAiError(error) && CONFIG_CODES.has(error.code)) {
      await setAltState(db, fileId, "failed", error.code);

      return { written: [] };
    }
    const message = isAiError(error) ? error.code : "ALT generation failed";
    await setAltState(db, fileId, "failed", message);
    throw error;
  }
};
