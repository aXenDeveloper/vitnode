/** Fixed values shared by the database, the API and the browser. Browser-safe. */

export const CONVERSATION_KINDS = ["direct", "group", "global"] as const;
export type ConversationKind = (typeof CONVERSATION_KINDS)[number];

/**
 * - `open`: everyone in it can write, subject to the policy.
 * - `request`: a first message waiting for the recipient to accept it.
 * - `declined`: the recipient turned the request down; read-only.
 * - `closed`: a member closed the direct conversation; reopening rechecks capacity.
 */
export const CONVERSATION_STATUSES = [
  "open",
  "request",
  "declined",
  "closed",
] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const MEMBER_ROLES = ["owner", "admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const MEMBER_STATES = ["active", "left", "removed"] as const;
export type MemberState = (typeof MEMBER_STATES)[number];

export const INVITE_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "cancelled",
  "expired",
] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const NOTIFICATION_MODES = ["all", "mentions", "none"] as const;
export type NotificationMode = (typeof NOTIFICATION_MODES)[number];

/** A conversation without its own setting: direct and group chats notify, the global chat is muted. */
export const DEFAULT_NOTIFICATION_MODE: Record<
  ConversationKind,
  NotificationMode
> = { direct: "all", global: "none", group: "all" };

export const CONTACT_AUDIENCES = [
  "members",
  "following",
  "mutual",
  "roles",
  "nobody",
] as const;
export type ContactAudience = (typeof CONTACT_AUDIENCES)[number];

export const TRANSLATION_MODES = ["off", "manual", "auto"] as const;
export type TranslationMode = (typeof TRANSLATION_MODES)[number];

export const PANEL_SIDES = ["left", "right"] as const;
export type PanelSide = (typeof PANEL_SIDES)[number];

export const SCHEDULED_STATUSES = [
  "pending",
  "sent",
  "cancelled",
  "failed",
] as const;
export type ScheduledStatus = (typeof SCHEDULED_STATUSES)[number];

export const FILE_KINDS = ["image", "document", "archive"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** What a group's timeline records about its members and settings. */
export const SYSTEM_EVENTS = [
  "group_created",
  "member_joined",
  "member_left",
  "member_removed",
  "group_renamed",
  "group_updated",
  "ownership_transferred",
  "role_changed",
] as const;
export type SystemEventType = (typeof SYSTEM_EVENTS)[number];

/** Messages per history page, and the most a client may ask for. */
export const MESSAGES_PAGE_SIZE = 40;
export const MESSAGES_PAGE_MAX = 50;
export const INBOX_PAGE_SIZE = 30;

/** How long a message request or a group invitation can be answered. */
export const REQUEST_TTL_DAYS = 14;

/** Typing is renewed at most this often while someone writes, and expires after the second value. */
export const TYPING_RENEW_MS = 3000;
export const TYPING_EXPIRE_MS = 5000;

export const MAX_FILES_PER_MESSAGE = 10;
export const MAX_PINS_PER_CONVERSATION = 50;
export const MAX_SCHEDULED_PER_MEMBER = 50;

/** Messages one summary and one translation request may read, whatever an admin sets. */
export const SUMMARY_MAX_MESSAGES = 500;
export const TRANSLATE_MAX_MESSAGES = 20;
