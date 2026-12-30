import type { Context } from "hono";

import { AiError, isAiError } from "@vitnode/api/lib/ai/errors";
import { loadPublicPeople } from "@vitnode/api/lib/public-people";
import { and, count, desc, eq, gt, inArray, max, min } from "drizzle-orm";

import type { Summary } from "@/contract/ai";

import { chats_summaries } from "@/database/ai";
import { chats_members } from "@/database/conversations";
import { chats_messages } from "@/database/messages";

import type { Actor, Db } from "../viewer";
import type {
  SummarizeAiInput,
  SummaryMessage,
  SummaryPoints,
} from "./actions";
import type { AiFeature, AiGate } from "./gate";
import type { Snapshot } from "./sources";

import { loadAccess } from "../access";
import { refuse } from "../errors";
import {
  SUMMARIZE_AI_ACTION,
  SUMMARIZE_PROMPT_VERSION,
  SUMMARY_MAX_CHARACTERS,
} from "./actions";
import { aiRefusal } from "./errors";
import {
  featureRefusal,
  isAiOn,
  loadAiConsent,
  loadAiFeatures,
  loadAiGate,
  viewerScope,
} from "./gate";
import { withAiGuard } from "./guard";
import { parseLocale } from "./locale";
import { nextRunKey } from "./run-key";
import { shareAiWork, withAiRun } from "./runs";
import { findValidSources, recheck, unreadForSummary } from "./sources";
import {
  checkPoints,
  clampText,
  createLabels,
  idsOf,
  isEmptySummary,
  joinPoints,
  lengthOf,
  mapTexts,
  summaryText,
  TOKEN_PATTERN,
} from "./summary-text";

const SUMMARY_TTL_MS = 24 * 60 * 60 * 1000;
/** Provider calls that read messages; one more combines them. The hard ceiling of one summary's cost. */
const MAX_READING_RUNS = 5;

type SummaryRow = typeof chats_summaries.$inferSelect;

/**
 * Packs messages into batches from the newest back, so what does not fit is the
 * oldest. `newestFirst` in, batches and their messages oldest first out.
 */
export const packNewest = <T extends { text: string }>(
  newestFirst: readonly T[],
  {
    maxBatchCharacters,
    maxBatches,
    maxCharacters,
  }: { maxBatchCharacters: number; maxBatches: number; maxCharacters: number },
): T[][] => {
  const batches: T[][] = [];
  let total = 0;
  let size = 0;
  for (const item of newestFirst) {
    const { length } = item.text;
    if (total + length > maxCharacters || length > maxBatchCharacters) break;
    const last = batches.at(-1);
    if (last && size + length <= maxBatchCharacters) {
      last.push(item);
      size += length;
    } else {
      if (batches.length === maxBatches) break;
      batches.push([item]);
      size = length;
    }
    total += length;
  }

  return batches.reverse().map(batch => batch.reverse());
};

/** Never below what the viewer may see: the boundary comes from the browser. */
const clampAfter = async (
  db: Db,
  { access }: Pick<AiGate, "access">,
  after: number,
): Promise<number> => {
  const [stay] = await db
    .select({ after: min(chats_members.visibleAfter) })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, access.conversation.id),
        eq(chats_members.userId, access.viewer.id),
      ),
    );

  return Math.max(after, stay?.after ?? 0);
};

/** The stored summary for the browser, or `null` when any message it read changed, went or is no longer the viewer's to see. */
const presentSummary = async (
  c: Context,
  gate: AiGate,
  row: SummaryRow,
): Promise<null | Summary> => {
  const db = c.get("db");
  const sources = new Map(
    Object.entries(row.sources).map(([id, version]) => [Number(id), version]),
  );
  if (row.scope !== (await viewerScope(db, gate.access, gate.consent))) {
    return null;
  }
  const valid = await findValidSources(db, gate, sources);
  if (sources.size === 0 || valid.size !== sources.size) return null;

  const texts = Object.values(row.content).flat();
  const mentioned = texts.flatMap(point =>
    [...point.text.matchAll(TOKEN_PATTERN)].map(match => Number(match[1])),
  );
  const [[counted], [times], people, cited] = await Promise.all([
    db
      .select({ total: count() })
      .from(chats_messages)
      .where(
        unreadForSummary(db, gate, {
          after: row.afterSequence,
          through: row.throughSequence,
        }),
      ),
    db
      .select({
        from: min(chats_messages.createdAt),
        to: max(chats_messages.createdAt),
      })
      .from(chats_messages)
      .where(inArray(chats_messages.id, [...sources.keys()])),
    loadPublicPeople(c, mentioned),
    db
      .select({ id: chats_messages.id, sequence: chats_messages.sequence })
      .from(chats_messages)
      .where(
        inArray(chats_messages.id, [
          ...new Set(texts.flatMap(point => point.messageIds)),
        ]),
      ),
  ]);
  if (!times?.from || !times.to) return null;
  const nameOf = (id: number) => {
    const person = people.get(id);

    return person ? (person.fullName ?? person.name) : "…";
  };

  return {
    afterSequence: row.afterSequence,
    content: mapTexts(row.content, text =>
      clampText(text.replace(TOKEN_PATTERN, (_, id) => nameOf(Number(id)))),
    ),
    conversationId: row.conversationId,
    createdAt: row.createdAt.toISOString(),
    from: times.from.toISOString(),
    id: row.id,
    messageCount: counted.total,
    omittedCount: Math.max(0, counted.total - sources.size),
    sequences: Object.fromEntries(
      cited.map(({ id, sequence }) => [id, sequence]),
    ),
    throughSequence: row.throughSequence,
    to: times.to.toISOString(),
  };
};

const findStored = async (
  db: Db,
  gate: AiGate,
  feature: AiFeature,
  {
    after,
    locale,
    through,
  }: { after: number; locale: string; through?: number },
): Promise<SummaryRow | undefined> => {
  const [row] = await db
    .select()
    .from(chats_summaries)
    .where(
      and(
        eq(chats_summaries.userId, gate.access.viewer.id),
        eq(chats_summaries.conversationId, gate.access.conversation.id),
        eq(chats_summaries.afterSequence, after),
        through === undefined
          ? undefined
          : eq(chats_summaries.throughSequence, through),
        eq(chats_summaries.locale, locale),
        eq(chats_summaries.promptVersion, SUMMARIZE_PROMPT_VERSION),
        inArray(chats_summaries.modelId, feature.modelIds),
        gt(chats_summaries.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(chats_summaries.throughSequence), desc(chats_summaries.id))
    .limit(1);

  return row;
};

/** The newest messages of the range as the model reads them, in batches, and who is who. */
const readRange = async (
  c: Context,
  gate: AiGate,
  feature: AiFeature,
  range: { after: number; through: number },
) => {
  const db = c.get("db");
  const { relations, settings, viewer } = gate.access;
  const rows = await db
    .select({
      body: chats_messages.body,
      id: chats_messages.id,
      replyToId: chats_messages.replyToId,
      senderId: chats_messages.senderId,
      text: chats_messages.text,
      version: chats_messages.version,
    })
    .from(chats_messages)
    .where(unreadForSummary(db, gate, range))
    .orderBy(desc(chats_messages.sequence))
    .limit(settings.summaryMaxMessages);

  const labels = createLabels(
    rows.map(row => row.text),
    relations.blocked,
  );
  const reader = labels.of(viewer.id);
  const newestFirst = rows.flatMap(row =>
    row.body && row.senderId !== null
      ? [
          {
            by: labels.of(row.senderId),
            id: row.id,
            replyToId: row.replyToId,
            text: summaryText(row.body, labels.of) || "[…]",
            version: row.version,
          },
        ]
      : [],
  );
  const batches = packNewest(newestFirst, {
    maxBatchCharacters: feature.maxInputCharacters,
    maxBatches: MAX_READING_RUNS,
    maxCharacters: SUMMARY_MAX_CHARACTERS,
  });
  const used = batches.flat();
  const sources = new Map(used.map(item => [item.id, item.version]));

  const answered = used.flatMap(({ replyToId }) =>
    replyToId !== null && !sources.has(replyToId) ? [replyToId] : [],
  );
  const own = new Set(
    answered.length === 0
      ? []
      : (
          await db
            .select({ id: chats_messages.id })
            .from(chats_messages)
            .where(
              and(
                inArray(chats_messages.id, answered),
                eq(chats_messages.senderId, viewer.id),
              ),
            )
        ).map(row => row.id),
  );
  const toInput = (item: (typeof used)[number]): SummaryMessage => ({
    by: item.by,
    id: item.id,
    ...(item.replyToId !== null &&
      sources.has(item.replyToId) && { replyTo: item.replyToId }),
    ...(item.replyToId !== null &&
      own.has(item.replyToId) && { repliesToReader: true as const }),
    text: item.text,
  });

  return {
    batches: batches.map(batch => batch.map(toInput)),
    labels,
    reader,
    sources,
  };
};

/** The model answered, but nothing in it rests on the messages. */
const unusable = (): AiError =>
  new AiError("AI_INVALID_OUTPUT", "The summary had no valid sources.");

/**
 * Runs the batches one after another and combines them. Any failure fails the
 * whole summary: a gap would look like nothing happened there.
 */
const generate = async (
  c: Context,
  {
    batches,
    locale,
    maxInputCharacters,
    reader,
    signal,
    snapshot,
  }: {
    batches: SummaryMessage[][];
    locale: string;
    maxInputCharacters: number;
    reader: string;
    signal: AbortSignal;
    snapshot: Snapshot;
  },
): Promise<{ modelId: string; points: SummaryPoints }> => {
  const db = c.get("db");
  const { scope, sources, viewer } = snapshot;
  const run = async (
    input: SummarizeAiInput,
    knownIds: ReadonlySet<number>,
    part: number | string,
  ) => {
    const idempotencyKey = await nextRunKey(c, viewer.id, [
      "summarize",
      scope,
      SUMMARIZE_PROMPT_VERSION,
      locale,
      part,
      [...sources],
    ]);
    const { output, usage } = await withAiGuard(
      c,
      async () => (await recheck(c, db, snapshot)).valid.size === sources.size,
      async () =>
        await c.get("ai").run({
          action: SUMMARIZE_AI_ACTION,
          idempotencyKey,
          input,
          // No id: the usage history must not tell who talks where.
          resource: { id: null, type: "chats.conversation" },
          signal,
        }),
    );
    const points = checkPoints(output, knownIds);
    if (isEmptySummary(points)) throw unusable();

    return { modelId: usage.modelId, points };
  };

  const parts: Awaited<ReturnType<typeof run>>[] = [];
  for (const [index, messages] of batches.entries()) {
    parts.push(
      await run(
        { kind: "messages", locale, messages, reader },
        new Set(messages.map(message => message.id)),
        index,
      ),
    );
  }
  if (parts.length === 1) return parts[0];
  const points = parts.map(part => part.points);
  const size = points.reduce((total, part) => total + lengthOf(part), 0);
  if (size > maxInputCharacters) {
    return { modelId: parts[0].modelId, points: joinPoints(points) };
  }

  return await run(
    { kind: "parts", locale, parts: points, reader },
    new Set(points.flatMap(idsOf)),
    "combine",
  );
};

/**
 * Summarizes what the viewer has not read: `(afterSequence, now]` as it is when
 * the request arrives, clamped to what they may see. Their own messages do not
 * count, the oldest are left out first when a limit is reached, and
 * `omittedCount` says how many. Reading or making a summary never moves the
 * read position. The same range asked for again is answered from the stored
 * result while every message in it is unchanged and still visible.
 *
 * @throws `ai_nothing_to_do` with `limit` below the site's minimum, `conflict`
 * when a message changed meanwhile, or `ai_consent`, `ai_limit`,
 * `ai_unavailable`, `not_allowed`, `not_found`.
 */
export const summarizeUnread = async (
  c: Context,
  {
    afterSequence,
    conversationId,
    locale: requestedLocale,
    viewer,
  }: {
    afterSequence: number;
    conversationId: number;
    locale: string;
    viewer: Actor;
  },
): Promise<Summary> => {
  const db = c.get("db");
  const gate = await loadAiGate(c, db, { conversationId, viewer });
  const { summarize: feature } = await loadAiFeatures(c, viewer.id);
  const refused = featureRefusal(feature);
  if (refused) return refuse(refused);
  const locale = parseLocale(requestedLocale);
  if (!locale) return refuse("invalid_content");

  const through = gate.access.conversation.lastSequence;
  const after = await clampAfter(db, gate, afterSequence);
  const range = { after, through };
  const stored = await findStored(db, gate, feature, { ...range, locale });
  const known = stored && (await presentSummary(c, gate, stored));
  if (known) return known;

  const { summaryMinUnread } = gate.access.settings;
  const [{ total }] = await db
    .select({ total: count() })
    .from(chats_messages)
    .where(unreadForSummary(db, gate, range));
  if (total < summaryMinUnread) {
    return refuse("ai_nothing_to_do", { limit: summaryMinUnread });
  }

  const scope = await viewerScope(db, gate.access, gate.consent);
  const create = async (signal: AbortSignal): Promise<number> => {
    const { batches, labels, reader, sources } = await readRange(
      c,
      gate,
      feature,
      range,
    );
    if (sources.size === 0) return refuse("ai_unavailable");
    const snapshot: Snapshot = {
      conversationId,
      kind: "viewer",
      scope,
      sources,
      viewer,
    };
    const { modelId, points } = await withAiRun(
      {
        conversationId,
        isVoidedBy: changed => [...changed].some(id => sources.has(id)),
        signal,
      },
      async runSignal =>
        await generate(c, {
          batches,
          locale,
          maxInputCharacters: feature.maxInputCharacters,
          reader,
          signal: runSignal,
          snapshot,
        }),
    ).catch(async (error: unknown) => {
      if (!isAiError(error)) throw error;
      // Say what really happened first: consent withdrawn, access gone, a message edited.
      const { valid } = await recheck(c, db, snapshot);
      const refusal = aiRefusal(error);
      if (valid.size !== sources.size) return refuse("conflict");

      return refuse(
        refusal?.code ?? "ai_unavailable",
        refusal?.retryAt ? { retryAt: refusal.retryAt } : {},
      );
    });

    return await db.transaction(async tx => {
      const { valid } = await recheck(c, tx, snapshot, { lock: true });
      if (valid.size !== sources.size) return refuse("conflict");
      const values = {
        content: mapTexts(points, labels.toTokens),
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + SUMMARY_TTL_MS),
        modelId,
        promptVersion: SUMMARIZE_PROMPT_VERSION,
        sources: Object.fromEntries(sources),
      };
      const [row] = await tx
        .insert(chats_summaries)
        .values({
          ...values,
          afterSequence: after,
          conversationId,
          locale,
          scope,
          throughSequence: through,
          userId: viewer.id,
        })
        .onConflictDoUpdate({
          set: values,
          target: [
            chats_summaries.userId,
            chats_summaries.conversationId,
            chats_summaries.afterSequence,
            chats_summaries.throughSequence,
            chats_summaries.locale,
            chats_summaries.scope,
          ],
        })
        .returning({ id: chats_summaries.id });

      return row.id;
    });
  };

  const id = await shareAiWork(
    ["summary", viewer.id, conversationId, after, through, locale, scope].join(
      ":",
    ),
    c.req.raw.signal,
    create,
  );
  const [row] = await db
    .select()
    .from(chats_summaries)
    .where(eq(chats_summaries.id, id));
  const current = await loadAiGate(c, db, { conversationId, viewer });

  return (row && (await presentSummary(c, current, row))) ?? refuse("conflict");
};

/**
 * The newest stored summary that starts at the viewer's boundary, or `null`:
 * none, expired, a message it read changed or went, or AI is no longer allowed.
 * One that no longer holds is deleted.
 */
export const readSummary = async (
  c: Context,
  {
    afterSequence,
    conversationId,
    locale: requestedLocale,
    viewer,
  }: {
    afterSequence: number;
    conversationId: number;
    locale: string;
    viewer: Actor;
  },
): Promise<null | Summary> => {
  const db = c.get("db");
  const locale = parseLocale(requestedLocale);
  const access = await loadAccess(c, db, { conversationId, viewer });
  if (!locale || !isAiOn(access)) return null;
  const [consent, { summarize: feature }] = await Promise.all([
    loadAiConsent(db, access),
    loadAiFeatures(c, viewer.id),
  ]);
  if (!consent || feature.status !== "ready") return null;
  const gate = { access, consent };
  const row = await findStored(db, gate, feature, {
    after: await clampAfter(db, gate, afterSequence),
    locale,
  });
  if (!row) return null;
  const summary = await presentSummary(c, gate, row);
  if (!summary) {
    await db.delete(chats_summaries).where(eq(chats_summaries.id, row.id));
  }

  return summary;
};

/** Deletes one of the viewer's own summaries. Nothing happens for anyone else's. */
export const deleteSummary = async (
  c: Context,
  {
    conversationId,
    id,
    viewer,
  }: { conversationId: number; id: number; viewer: Actor },
): Promise<void> => {
  await c
    .get("db")
    .delete(chats_summaries)
    .where(
      and(
        eq(chats_summaries.id, id),
        eq(chats_summaries.conversationId, conversationId),
        eq(chats_summaries.userId, viewer.id),
      ),
    );
};
