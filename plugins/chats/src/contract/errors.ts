/**
 * Every refusal the chats API answers with, as `{ code }` plus the listed
 * details. The browser turns it into text with `@vitnode/chats.errors.<code>`.
 * `unavailable` is the one neutral answer for blocks, privacy settings and
 * restrictions of the other member: it must never say which one it was.
 */
export const CHATS_ERROR_CODES = [
  "unavailable",
  "sign_in_required",
  "not_allowed",
  "feature_off",
  "restricted",
  "silenced",
  "read_only",
  "not_found",
  "conflict",
  "invalid_content",
  "too_long",
  "blocked_words",
  "edit_window_closed",
  "rate_limited",
  "slow_mode",
  "daily_limit",
  "active_limit",
  "owned_groups_limit",
  "group_full",
  "already_member",
  "already_invited",
  "request_pending",
  "request_text_only",
  "request_expired",
  "request_withdrawn",
  "cannot_message_self",
  "direct_off",
  "invites_off",
  "owner_must_transfer",
  "file_too_large",
  "file_type",
  "file_unavailable",
  "files_too_large",
  "storage_full",
  "too_many_files",
  "too_many_pins",
  "too_many_scheduled",
  "schedule_time",
  "forward_private",
  "ai_consent",
  "ai_unavailable",
  "ai_limit",
  "ai_nothing_to_do",
] as const;
export type ChatsErrorCode = (typeof CHATS_ERROR_CODES)[number];

/** Safe details of a refusal. `retryAt` is an ISO time the action works again. */
export interface ChatsErrorBody {
  code: ChatsErrorCode;
  limit?: number;
  retryAt?: string;
}
