import { type AiErrorCode, isAiError } from "@vitnode/api/lib/ai/errors";

import type { ChatsErrorCode } from "@/contract/errors";

export interface AiRefusal {
  code: ChatsErrorCode;
  retryAt?: Date;
}

const LIMITS: ReadonlySet<AiErrorCode> = new Set([
  "AI_CONCURRENCY_LIMITED",
  "AI_DAILY_LIMIT_REACHED",
  "AI_RATE_LIMITED",
  "AI_USER_LIMIT_REACHED",
]);

/**
 * The chats refusal for a failed run, or `null` when the error is not from AI.
 * The member's own limits are `ai_limit`; a used-up site budget, a timeout and
 * a failing provider are `ai_unavailable`. Provider text is never passed on.
 */
export const aiRefusal = (error: unknown): AiRefusal | null => {
  if (!isAiError(error)) return null;
  const { resetsAt } = error.body;
  const retry = resetsAt ? { retryAt: new Date(resetsAt) } : {};
  if (error.code === "AI_UNAUTHORIZED") return { code: "not_allowed" };
  if (LIMITS.has(error.code)) return { code: "ai_limit", ...retry };

  return { code: "ai_unavailable", ...retry };
};
