import type { ChatsErrorBody, ChatsErrorCode } from "@/contract/errors";

import { CHATS_ERROR_CODES } from "@/contract/errors";

const KNOWN_CODES: ReadonlySet<string> = new Set(CHATS_ERROR_CODES);

const isErrorBody = (value: unknown): value is ChatsErrorBody =>
  typeof value === "object" &&
  value !== null &&
  "code" in value &&
  typeof value.code === "string" &&
  KNOWN_CODES.has(value.code);

/**
 * A refused or failed chats request. `code` is `null` when the server named no
 * reason, and `status` is `0` when it could not be reached. Show it with
 * `useChatsErrorText()`; `message` is for logs.
 */
export class ChatsRequestError extends Error {
  constructor(status: number, body?: ChatsErrorBody) {
    super(`The chats API answered ${status}${body ? ` (${body.code})` : ""}.`);
    this.name = "ChatsRequestError";
    this.status = status;
    this.code = body?.code ?? null;
    this.limit = body?.limit ?? null;
    this.retryAt = body?.retryAt ? new Date(body.retryAt) : null;
  }

  readonly code: ChatsErrorCode | null;
  readonly limit: null | number;
  /** When the action works again, if the server knows. */
  readonly retryAt: Date | null;
  readonly status: number;
}

/** The conversation is gone for this viewer: drop it instead of offering a retry. */
export const isGone = (error: unknown): boolean =>
  error instanceof ChatsRequestError &&
  (error.status === 404 || error.status === 403);

/**
 * What every chats request sends besides its route. The screens name the limit
 * and the time it ends themselves, so the site-wide message about too many
 * requests stays out of the way.
 */
export const chatsCall = (signal?: AbortSignal) => ({
  options: { cache: "no-store" as const, signal },
  showsRateLimit: false,
});

/** The body of a call's successful answers, `undefined` for an empty one. */
type AnswerOf<R> = R extends { ok: false }
  ? never
  : R extends { status: 204 }
    ? undefined
    : R extends { json: () => Promise<infer Body> }
      ? Body
      : never;

const isAbort = (error: unknown): boolean =>
  error instanceof Error && error.name === "AbortError";

/**
 * Reads what a chats route answered.
 *
 * @throws {@link ChatsRequestError}, or the `AbortError` of an aborted request.
 */
export const answerOf = async <R extends Response>(
  request: Promise<R>,
): Promise<AnswerOf<R>> => {
  const response: Response = await request.catch((error: unknown) => {
    if (isAbort(error)) throw error;
    throw new ChatsRequestError(0);
  });
  if (response.status === 204) return undefined as AnswerOf<R>;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ChatsRequestError(
      response.status,
      isErrorBody(body) ? body : undefined,
    );
  }

  return body as AnswerOf<R>;
};
