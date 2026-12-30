import { z } from "zod";

import { zodPeople } from "./messages";
import {
  CONVERSATION_KINDS,
  CONVERSATION_STATUSES,
  MEMBER_ROLES,
  NOTIFICATION_MODES,
  TRANSLATION_MODES,
} from "./values";

const zodId = z.number().int().positive();

/** Why the viewer cannot write here; the first that applies. `unavailable` is the neutral one. */
export const zodWriteBlock = z.enum([
  "unavailable",
  "direct_off",
  "restricted",
  "silenced",
  "read_only",
  "not_allowed",
  "request_pending",
  "request_received",
  "declined",
  "closed",
]);
export type WriteBlock = z.infer<typeof zodWriteBlock>;

export const zodViewerState = z.object({
  role: z.enum(MEMBER_ROLES),
  /** Where unread starts. Private to the viewer. */
  lastReadSequence: z.number().int(),
  isMarkedUnread: z.boolean(),
  isPinned: z.boolean(),
  isArchived: z.boolean(),
  /** What applies now, after a mute that ran out. */
  notificationMode: z.enum(NOTIFICATION_MODES),
  /** The viewer's own setting, or `null` for the default. */
  notificationOverride: z.enum(NOTIFICATION_MODES).nullable(),
  mutedUntil: z.string().nullable(),
  translationMode: z.enum(TRANSLATION_MODES),
  translationOverride: z.enum(TRANSLATION_MODES).nullable(),
});

/** What the viewer may do here right now. The server checks again on every action. */
export const zodCapabilities = z.object({
  canWrite: z.boolean(),
  writeBlock: zodWriteBlock.nullable(),
  /** A first message waiting for an answer: text only. */
  isTextOnly: z.boolean(),
  canUpload: z.boolean(),
  canReact: z.boolean(),
  canPin: z.boolean(),
  canSchedule: z.boolean(),
  canMentionAll: z.boolean(),
  canInvite: z.boolean(),
  canManageGroup: z.boolean(),
  canDeleteAny: z.boolean(),
  canReopen: z.boolean(),
  canTranslate: z.boolean(),
  canSummarize: z.boolean(),
  /** `consent`: someone in it has not agreed to AI. Never says who. */
  aiBlock: z.enum(["off", "consent", "not_allowed"]).nullable(),
  /** Another value means that what AI made before no longer counts. Only for comparing. */
  aiScope: z.string().nullable(),
  maxLength: z.number().int(),
  maxFileMb: z.number().int(),
});
export type Capabilities = z.infer<typeof zodCapabilities>;

export const zodLastMessage = z.object({
  id: zodId,
  sequence: z.number().int(),
  senderId: z.number().int().nullable(),
  createdAt: z.string(),
  /** Plain text, or `null` when there is nothing to show. */
  preview: z.string().nullable(),
  isDeleted: z.boolean(),
  hasFiles: z.boolean(),
  /** A system event's type, translated by the browser. */
  system: z.string().nullable(),
});

/** An inbox row. `peerId` is the other member of a direct conversation. */
export const zodConversationSummary = z.object({
  id: zodId,
  kind: z.enum(CONVERSATION_KINDS),
  status: z.enum(CONVERSATION_STATUSES),
  peerId: z.number().int().nullable(),
  name: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  memberCount: z.number().int(),
  lastSequence: z.number().int(),
  lastMessageAt: z.string(),
  lastMessage: zodLastMessage.nullable(),
  /** Unread messages from others, counted up to 100. */
  unreadCount: z.number().int(),
  unreadMentions: z.number().int(),
  viewer: zodViewerState,
});
export type ConversationSummary = z.infer<typeof zodConversationSummary>;

export const zodMember = z.object({
  userId: zodId,
  role: z.enum(MEMBER_ROLES),
  joinedAt: z.string(),
});
export type ConversationMember = z.infer<typeof zodMember>;

/**
 * How far others have received and read, only from members who share receipts,
 * to a viewer who shares theirs. Always empty in the global chat.
 */
export const zodReceipt = z.object({
  userId: zodId,
  deliveredSequence: z.number().int(),
  readSequence: z.number().int(),
});
export type Receipt = z.infer<typeof zodReceipt>;

export const zodConversation = zodConversationSummary.extend({
  description: z.string().nullable(),
  ownerId: z.number().int().nullable(),
  shareHistory: z.boolean(),
  version: z.number().int(),
  maxMembers: z.number().int().nullable(),
  /** The first page of members; more from `GET /conversations/{id}/members`. Empty for the global chat. */
  members: z.array(zodMember),
  receipts: z.array(zodReceipt),
  capabilities: zodCapabilities,
  requestExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  mutation: z.number().int(),
  people: zodPeople,
});
export type Conversation = z.infer<typeof zodConversation>;

export const INBOX_FILTERS = [
  "all",
  "unread",
  "groups",
  "requests",
  "archived",
] as const;
export const zodInboxFilter = z.enum(INBOX_FILTERS);
export type InboxFilter = z.infer<typeof zodInboxFilter>;

export const zodInvite = z.object({
  id: zodId,
  conversationId: zodId,
  inviterId: zodId,
  groupName: z.string(),
  groupAvatarUrl: z.string().nullable(),
  memberCount: z.number().int(),
  maxMembers: z.number().int(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type Invite = z.infer<typeof zodInvite>;

/** An open invitation as the group's owner and admins see it. */
export const zodGroupInvite = z.object({
  id: zodId,
  inviteeId: zodId,
  inviterId: zodId,
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type GroupInvite = z.infer<typeof zodGroupInvite>;

/** Pinned rows come first, then the newest. `invites` only with the first `requests` page. */
export const zodInboxPage = z.object({
  conversations: z.array(zodConversationSummary),
  invites: z.array(zodInvite),
  people: zodPeople,
  nextCursor: z.string().nullable(),
});
export type InboxPage = z.infer<typeof zodInboxPage>;

/** `unread` counts distinct direct and group conversations that are not muted. */
export const zodBadge = z.object({
  unread: z.number().int(),
  mutedUnread: z.number().int(),
  requests: z.number().int(),
  global: z.object({
    isEnabled: z.boolean(),
    unread: z.number().int(),
    mentions: z.number().int(),
  }),
});
export type Badge = z.infer<typeof zodBadge>;

/** Whether the viewer can write to a member: straight away, with a request, or not at all. */
export const zodContactState = z.object({
  state: z.enum(["direct", "request", "unavailable"]),
  conversationId: z.number().int().nullable(),
});
export type ContactState = z.infer<typeof zodContactState>;
