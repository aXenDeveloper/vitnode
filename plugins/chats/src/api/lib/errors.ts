import type { ContentfulStatusCode } from "hono/utils/http-status";

import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { ChatsErrorBody, ChatsErrorCode } from "@/contract/errors";

import { CHATS_ERROR_CODES } from "@/contract/errors";

/** Every chats response is private: no shared cache may keep one. */
export const PRIVATE = { "Cache-Control": "private, no-store" };

const STATUS: Partial<Record<ChatsErrorCode, ContentfulStatusCode>> = {
  ai_limit: 429,
  ai_nothing_to_do: 422,
  ai_unavailable: 503,
  already_invited: 409,
  already_member: 409,
  blocked_words: 422,
  cannot_message_self: 422,
  conflict: 409,
  daily_limit: 429,
  file_too_large: 413,
  file_type: 415,
  file_unavailable: 422,
  files_too_large: 413,
  group_full: 409,
  invalid_content: 422,
  not_found: 404,
  rate_limited: 429,
  request_expired: 409,
  request_pending: 409,
  request_text_only: 422,
  request_withdrawn: 409,
  schedule_time: 422,
  sign_in_required: 401,
  slow_mode: 429,
  too_long: 422,
  too_many_files: 422,
  too_many_pins: 409,
  too_many_scheduled: 409,
};

/** Throws the refusal the browser translates by `code`; 403 unless the code names another status. */
export const refuse = (
  code: ChatsErrorCode,
  details: { limit?: number; retryAt?: Date } = {},
): never => {
  const status = STATUS[code] ?? 403;
  const body: ChatsErrorBody = {
    code,
    ...(details.limit === undefined ? {} : { limit: details.limit }),
    ...(details.retryAt ? { retryAt: details.retryAt.toISOString() } : {}),
  };
  throw new HTTPException(status, {
    res: Response.json(body, { headers: PRIVATE, status }),
  });
};

export const zodChatsError = z.object({
  code: z.enum(CHATS_ERROR_CODES),
  limit: z.number().optional(),
  retryAt: z.string().optional(),
});

/** A JSON response entry for a route's `responses`. */
export const json = <Schema extends z.ZodType>(
  schema: Schema,
  description: string,
) => ({ content: { "application/json": { schema } }, description });

/** The refusals every chats route can answer with. */
export const REFUSALS = {
  401: json(zodChatsError, "Not signed in"),
  403: json(
    zodChatsError,
    "Not allowed; `code` says why without naming anyone",
  ),
  404: json(zodChatsError, "Nothing here the caller may see"),
  409: json(zodChatsError, "Changed meanwhile, or already done"),
  422: json(zodChatsError, "The content was refused"),
  429: json(zodChatsError, "A limit was reached; `retryAt` when it is known"),
};
