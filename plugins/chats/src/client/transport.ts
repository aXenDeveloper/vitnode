import { rawFetcher } from "@vitnode/core/tanstack/fetcher";

import type { ChatsErrorBody, ChatsErrorCode } from "@/contract/errors";

import { CHATS_ERROR_CODES } from "@/contract/errors";
import { manifest } from "@/manifest.gen";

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

type QueryValue = boolean | null | number | string | undefined;

export interface ChatsRequest {
  body?: unknown;
  formData?: FormData;
  method: "delete" | "get" | "patch" | "post" | "put";
  module: string;
  params?: Record<string, number | string>;
  path: string;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
}

const queryStrings = (
  query: ChatsRequest["query"],
): Record<string, string> | undefined =>
  query &&
  Object.fromEntries(
    Object.entries(query)
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== "",
      )
      .map(([key, value]) => [key, String(value)]),
  );

const readBody = async (response: Response): Promise<unknown> =>
  await response.json().catch(() => null);

/**
 * One chats request. Built on `rawFetcher` because the typed fetcher answers
 * every 429 with a site-wide toast, on top of the one here that names the limit
 * and the time it ends.
 *
 * @throws {@link ChatsRequestError}, or the `AbortError` of an aborted request.
 */
export const send = async <Result>({
  query,
  signal,
  ...request
}: ChatsRequest): Promise<Result> => {
  const response = await rawFetcher({
    ...request,
    options: { cache: "no-store", signal },
    pluginId: manifest.id,
    query: queryStrings(query),
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new ChatsRequestError(0);
  });
  if (response.status === 204) return undefined as Result;
  const body = await readBody(response);
  if (!response.ok) {
    throw new ChatsRequestError(
      response.status,
      isErrorBody(body) ? body : undefined,
    );
  }

  return body as Result;
};
