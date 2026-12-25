import { z } from "zod";

import { zodBody } from "./messages";
import { TRANSLATE_MAX_MESSAGES } from "./values";

const zodId = z.number().int().positive();

export const zodTranslateRequest = z.object({
  messageIds: z.array(zodId).min(1).max(TRANSLATE_MAX_MESSAGES),
  targetLocale: z.string().min(2).max(32),
  /** Asked for by hand: also translate what automatic translation skips. */
  force: z.boolean().default(false),
});

/** One message's outcome. `skipped`: nothing to translate, or already in the target language. */
export const zodTranslation = z.object({
  messageId: zodId,
  version: z.number().int(),
  status: z.enum(["translated", "skipped", "failed"]),
  sourceLocale: z.string().nullable(),
  targetLocale: z.string(),
  body: zodBody.nullable(),
});
export type Translation = z.infer<typeof zodTranslation>;
export const zodTranslateResponse = z.object({
  translations: z.array(zodTranslation),
});

/** A bullet of a summary; every one points at messages the reader can open. */
export const zodSummaryPoint = z.object({
  text: z.string().min(1).max(600),
  messageIds: z.array(zodId).min(1).max(8),
});
export const zodSummaryContent = z.object({
  topics: z.array(zodSummaryPoint).max(12),
  decisions: z.array(zodSummaryPoint).max(12),
  /** Things that need the reader. */
  actions: z.array(zodSummaryPoint).max(12),
  questions: z.array(zodSummaryPoint).max(12),
});
export type SummaryContent = z.infer<typeof zodSummaryContent>;

/**
 * The unread range is `(afterSequence, throughSequence]`. The client sends the
 * boundary it froze when the thread opened; the server never goes below the
 * reader's visibility or above what exists.
 */
export const zodSummarizeRequest = z.object({
  afterSequence: z.number().int().min(0),
  locale: z.string().min(2).max(32),
});
export const zodSummary = z.object({
  id: zodId,
  conversationId: zodId,
  afterSequence: z.number().int(),
  throughSequence: z.number().int(),
  /** Unread messages in the range the reader can see, their own left out. */
  messageCount: z.number().int(),
  /** Of those, how many were left out because of a limit: the oldest ones. */
  omittedCount: z.number().int(),
  from: z.string(),
  to: z.string(),
  content: zodSummaryContent,
  /** Sequence of every message the points name, by message id, to jump to them. */
  sequences: z.record(z.string(), z.number().int()),
  createdAt: z.string(),
});
export type Summary = z.infer<typeof zodSummary>;
