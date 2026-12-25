import type { AutoTranslateSource } from "@vitnode/api/content/auto-translate";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";
import type { Context } from "hono";

import { inFlightOwner } from "@vitnode/api/lib/settled-memo";
import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";

import type { Translation } from "@/contract/ai";

import { chats_translations } from "@/database/ai";
import { chats_messages } from "@/database/messages";

import type { Actor } from "../viewer";
import type { AiRefusal } from "./errors";
import type { Snapshot } from "./sources";

import { refuse } from "../errors";
import {
  TRANSLATE_AI_ACTION,
  TRANSLATE_BATCH_CHARACTERS,
  TRANSLATE_PROMPT_VERSION,
} from "./actions";
import { aiRefusal } from "./errors";
import { featureRefusal, loadAiFeatures, loadAiGate } from "./gate";
import { withAiGuard } from "./guard";
import { parseLocale } from "./locale";
import { nextRunKey } from "./run-key";
import { withAiRun } from "./runs";
import { readableByAi, recheck } from "./sources";
import {
  charactersOf,
  planTranslation,
  rebuildTranslation,
} from "./translate-body";

const TRANSLATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Provider calls one request may cause; what does not fit is `failed` and can be asked for again. */
const MAX_RUNS_PER_REQUEST = 4;

interface Job {
  body: RichTextDocument;
  characters: number;
  id: number;
  key: string;
  source: AutoTranslateSource;
  sourceLocale: null | string;
  version: number;
}

type Outcome = null | RichTextDocument;

/** Messages being translated right now, so members reading together pay once. */
const inFlight = new WeakMap<object, Map<string, Promise<Outcome>>>();

const ownedInFlight = (): Map<string, Promise<Outcome>> => {
  const owner = inFlightOwner();
  const known = inFlight.get(owner) ?? new Map<string, Promise<Outcome>>();
  inFlight.set(owner, known);

  return known;
};

/** Splits jobs in order; one longer than a batch gets a batch of its own. */
export const batchJobs = <T extends { characters: number }>(
  jobs: readonly T[],
  {
    maxCharacters,
    maxMessages,
  }: { maxCharacters: number; maxMessages: number },
): T[][] => {
  const batches: T[][] = [];
  let size = 0;
  for (const job of jobs) {
    const last = batches.at(-1);
    if (
      last &&
      last.length < maxMessages &&
      size + job.characters <= maxCharacters
    ) {
      last.push(job);
      size += job.characters;
    } else {
      batches.push([job]);
      size = job.characters;
    }
  }

  return batches;
};

const snapshotOf = (
  jobs: readonly Pick<Job, "id" | "version">[],
  base: Omit<Snapshot, "sources">,
): Snapshot => ({
  ...base,
  sources: new Map(jobs.map(job => [job.id, job.version])),
});

/** One provider call. Resolves to the documents that were stored, by message id. */
const runBatch = async (
  c: Context,
  jobs: readonly Job[],
  {
    base,
    targetLocale,
  }: { base: Omit<Snapshot, "sources">; targetLocale: string },
): Promise<Map<number, RichTextDocument>> => {
  const db = c.get("db");
  const snapshot = snapshotOf(jobs, base);
  const idempotencyKey = await nextRunKey(c, base.viewer.id, [
    "translate",
    jobs.map(job => job.key),
  ]);
  const { output, usage } = await withAiRun(
    {
      conversationId: base.conversationId,
      // One changed message is discarded alone; the rest are still wanted.
      isVoidedBy: changed => jobs.every(job => changed.has(job.id)),
    },
    async signal =>
      await withAiGuard(
        c,
        async () => (await recheck(c, db, snapshot)).valid.size === jobs.length,
        async () =>
          await c.get("ai").run({
            action: TRANSLATE_AI_ACTION,
            idempotencyKey,
            input: {
              messages: jobs.map((job, index) => ({
                blocks: job.source.blocks,
                id: `m${index + 1}`,
                sourceLocale: job.sourceLocale,
              })),
              targetLocale,
            },
            // No id: the usage history must not tell who talks where.
            resource: { id: null, type: "chats.conversation" },
            signal,
          }),
      ),
  );

  const bodies = new Map<number, RichTextDocument>();
  jobs.forEach((job, index) => {
    const answers = output.messages.filter(
      message => message.id === `m${index + 1}`,
    );
    const body =
      answers.length === 1
        ? rebuildTranslation(job.body, job.source, answers[0].segments)
        : null;
    if (body) bodies.set(job.id, body);
  });
  if (bodies.size === 0) return bodies;

  return await db.transaction(async tx => {
    const { valid } = await recheck(c, tx, snapshot, { lock: true });
    const rows = jobs.flatMap(job => {
      const body = bodies.get(job.id);
      if (!body || !valid.has(job.id)) return [];

      return {
        body,
        conversationId: base.conversationId,
        expiresAt: new Date(Date.now() + TRANSLATION_TTL_MS),
        messageId: job.id,
        messageVersion: job.version,
        modelId: usage.modelId,
        promptVersion: TRANSLATE_PROMPT_VERSION,
        scope: base.scope,
        sourceLocale: job.sourceLocale,
        targetLocale,
      };
    });
    if (rows.length > 0) {
      await tx
        .insert(chats_translations)
        .values(rows)
        .onConflictDoUpdate({
          // The same text under the same scope; only an expired row is replaced.
          set: {
            body: sql`excluded."body"`,
            createdAt: new Date(),
            expiresAt: sql`excluded."expiresAt"`,
          },
          setWhere: lte(chats_translations.expiresAt, new Date()),
          target: [
            chats_translations.messageId,
            chats_translations.messageVersion,
            chats_translations.targetLocale,
            chats_translations.modelId,
            chats_translations.promptVersion,
            chats_translations.scope,
          ],
        });
    }

    return new Map(rows.map(row => [row.messageId, row.body]));
  });
};

/** Translates `jobs`, sharing messages another request already works on. */
const runJobs = async (
  c: Context,
  jobs: readonly Job[],
  options: {
    base: Omit<Snapshot, "sources">;
    maxCharacters: number;
    maxMessages: number;
    targetLocale: string;
  },
): Promise<{
  bodies: Map<number, RichTextDocument>;
  refusal: AiRefusal | null;
}> => {
  const pending = ownedInFlight();
  const shared: { id: number; outcome: Promise<Outcome> }[] = [];
  const own: Job[] = [];
  const settle = new Map<number, (outcome: Outcome) => void>();
  for (const job of jobs) {
    const outcome = pending.get(job.key);
    if (outcome) {
      shared.push({ id: job.id, outcome });
      continue;
    }
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    pending.set(job.key, promise);
    settle.set(job.id, resolve);
    own.push(job);
  }

  const bodies = new Map<number, RichTextDocument>();
  let refusal: AiRefusal | null = null;
  try {
    const batches = batchJobs(own, options).slice(0, MAX_RUNS_PER_REQUEST);
    for (const batch of batches) {
      // Nobody is left to read the rest. A batch already sent is still kept.
      if (refusal || c.req.raw.signal.aborted) break;
      try {
        for (const [id, body] of await runBatch(c, batch, options)) {
          bodies.set(id, body);
          settle.get(id)?.(body);
        }
      } catch (error) {
        refusal = aiRefusal(error);
        if (!refusal) throw error;
      }
    }
  } finally {
    for (const job of own) {
      settle.get(job.id)?.(null);
      pending.delete(job.key);
    }
  }
  for (const { id, outcome } of shared) {
    const body = await outcome;
    if (body) bodies.set(id, body);
  }

  return { bodies, refusal };
};

/**
 * Translates messages of a conversation for the viewer. The client names the
 * messages; what is sent is read here, from what the viewer may see and
 * everyone concerned agreed to. Stored translations cost nothing. A message
 * that cannot be translated is `failed` and keeps its original; an id the
 * viewer cannot see is `skipped`, the same as one that does not exist.
 *
 * @throws The refusal (`ai_consent`, `ai_limit`, `ai_unavailable`,
 * `not_allowed`, `not_found`) when nothing could be translated because of it.
 */
export const translateMessages = async (
  c: Context,
  {
    conversationId,
    force,
    messageIds,
    targetLocale: requestedLocale,
    viewer,
  }: {
    conversationId: number;
    force: boolean;
    messageIds: readonly number[];
    targetLocale: string;
    viewer: Actor;
  },
): Promise<Translation[]> => {
  const db = c.get("db");
  const gate = await loadAiGate(c, db, { conversationId, viewer });
  const { translate: feature } = await loadAiFeatures(c, viewer.id);
  const refused = featureRefusal(feature);
  if (refused) return refuse(refused);
  const targetLocale = parseLocale(requestedLocale);
  if (!targetLocale) return refuse("invalid_content");

  const { preferences, settings } = gate.access;
  const { scope } = gate.consent;
  const ids = [...new Set(messageIds)];
  const rows = await db
    .select({
      body: chats_messages.body,
      id: chats_messages.id,
      version: chats_messages.version,
    })
    .from(chats_messages)
    .where(and(readableByAi(db, gate), inArray(chats_messages.id, ids)));

  const results = new Map<number, Translation>();
  const jobs: Job[] = [];
  for (const { body, id, version } of rows) {
    if (!body) continue;
    const plan = planTranslation(body, {
      force,
      ignored: preferences.translateIgnored,
      targetLocale,
    });
    results.set(id, {
      body: null,
      messageId: id,
      sourceLocale: plan.sourceLocale,
      status: plan.isSkipped ? "skipped" : "failed",
      targetLocale,
      version,
    });
    if (plan.isSkipped) continue;
    jobs.push({
      body,
      characters: charactersOf(plan.source),
      id,
      key: [id, version, targetLocale, TRANSLATE_PROMPT_VERSION, scope].join(
        ":",
      ),
      source: plan.source,
      sourceLocale: plan.sourceLocale,
      version,
    });
  }
  const complete = (id: number, body: RichTextDocument) => {
    const result = results.get(id);
    if (result) results.set(id, { ...result, body, status: "translated" });
  };

  const stored =
    jobs.length === 0
      ? []
      : await db
          .select({
            body: chats_translations.body,
            messageId: chats_translations.messageId,
            version: chats_translations.messageVersion,
          })
          .from(chats_translations)
          .where(
            and(
              inArray(
                chats_translations.messageId,
                jobs.map(job => job.id),
              ),
              eq(chats_translations.targetLocale, targetLocale),
              eq(chats_translations.promptVersion, TRANSLATE_PROMPT_VERSION),
              eq(chats_translations.scope, scope),
              inArray(chats_translations.modelId, feature.modelIds),
              gt(chats_translations.expiresAt, new Date()),
            ),
          );
  const versions = new Map(jobs.map(job => [job.id, job.version]));
  for (const row of stored) {
    if (versions.get(row.messageId) === row.version) {
      complete(row.messageId, row.body);
      versions.delete(row.messageId);
    }
  }

  const missing = jobs.filter(job => versions.has(job.id));
  if (missing.length > 0) {
    const base = { conversationId, kind: "consent" as const, scope, viewer };
    const { bodies, refusal } = await runJobs(c, missing, {
      base,
      maxCharacters: Math.min(
        TRANSLATE_BATCH_CHARACTERS,
        feature.maxInputCharacters,
      ),
      maxMessages: settings.translateMaxMessages,
      targetLocale,
    });
    // The provider took a while: consent, access or a message may have changed.
    const { valid } = await recheck(c, db, snapshotOf(jobs, base));
    for (const [id, body] of bodies) complete(id, body);
    for (const job of jobs) {
      const result = results.get(job.id);
      if (result && !valid.has(job.id)) {
        results.set(job.id, { ...result, body: null, status: "failed" });
      }
    }
    const isAnyDone = [...results.values()].some(
      result => result.status === "translated",
    );
    if (refusal && !isAnyDone) {
      return refuse(
        refusal.code,
        refusal.retryAt ? { retryAt: refusal.retryAt } : {},
      );
    }
  }

  return ids.map(
    id =>
      results.get(id) ?? {
        body: null,
        messageId: id,
        sourceLocale: null,
        status: "skipped",
        targetLocale,
        version: 0,
      },
  );
};
