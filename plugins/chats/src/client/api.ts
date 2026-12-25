import type { ContentPublicPerson } from "@vitnode/api/content/public-person";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";
import type { z } from "zod";

import { buildApiUrl } from "@vitnode/core/lib/fetcher/raw";

import type { Summary, zodTranslateResponse } from "@/contract/ai";
import type {
  Badge,
  ContactState,
  Conversation,
  ConversationMember,
  ConversationSummary,
  InboxFilter,
  InboxPage,
  GroupInvite,
} from "@/contract/conversations";
import type {
  ChatFile,
  ChatMessage,
  ChatPeople,
  ChatReaction,
  MessageChanges,
  MessagePage,
  ScheduledMessage,
  SearchResult,
  SendMessageInput,
} from "@/contract/messages";
import type {
  ChatsPreferences,
  ChatsSettings,
  ViewerProfile,
} from "@/contract/settings";
import type {
  FileKind,
  MemberRole,
  NotificationMode,
  TranslationMode,
} from "@/contract/values";

import { manifest } from "@/manifest.gen";

import { send } from "./transport";

/**
 * Every chats route the browser calls, one typed function each. All of them
 * throw a `ChatsRequestError` when the server refuses or cannot be reached.
 */

export { ChatsRequestError, isGone } from "./transport";

type Read = AbortSignal | undefined;

// ---- account ---------------------------------------------------------------

export const getViewerProfile = async (signal?: Read) =>
  await send<ViewerProfile>({
    method: "get",
    module: "account",
    path: "/profile",
    signal,
  });

export const updatePreferences = async (body: Partial<ChatsPreferences>) =>
  await send<ViewerProfile>({
    body,
    method: "patch",
    module: "account",
    path: "/preferences",
  });

// ---- inbox -----------------------------------------------------------------

export const getInbox = async (
  query: { cursor?: null | string; filter: InboxFilter; search?: string },
  signal?: Read,
) =>
  await send<InboxPage>({
    method: "get",
    module: "inbox",
    path: "/",
    query,
    signal,
  });

export const getBadge = async (signal?: Read) =>
  await send<Badge>({
    method: "get",
    module: "inbox",
    path: "/badge",
    signal,
  });

export type ContactPurpose = "direct" | "group";

/** Members the viewer may write to or invite; at most 20. */
export const searchContacts = async (
  query: { conversationId?: number; purpose: ContactPurpose; search: string },
  signal?: Read,
) =>
  await send<{ people: ContentPublicPerson[] }>({
    method: "get",
    module: "inbox",
    path: "/contacts",
    query,
    signal,
  });

export const getContactState = async (userId: number, signal?: Read) =>
  await send<ContactState>({
    method: "get",
    module: "inbox",
    params: { userId },
    path: "/contacts/{userId}",
    signal,
  });

// ---- conversations ---------------------------------------------------------

/** Sends the first message; the server creates the conversation with it. */
export const startDirect = async (body: {
  message: SendMessageInput;
  userId: number;
}) =>
  await send<{ conversation: Conversation; message: ChatMessage }>({
    body,
    method: "post",
    module: "conversations",
    path: "/direct",
  });

export const getConversation = async (id: number, signal?: Read) =>
  await send<Conversation>({
    method: "get",
    module: "conversations",
    params: { id },
    path: "/{id}",
    signal,
  });

export interface MembersPage {
  members: ConversationMember[];
  nextCursor: null | string;
  people: ChatPeople;
}

export const getMembers = async (
  id: number,
  cursor?: null | string,
  signal?: Read,
) =>
  await send<MembersPage>({
    method: "get",
    module: "conversations",
    params: { id },
    path: "/{id}/members",
    query: { cursor },
    signal,
  });

export interface ConversationStatePatch {
  isArchived?: boolean;
  isMarkedUnread?: boolean;
  isPinned?: boolean;
  /** ISO time a mute ends; `null` with `notificationOverride: "none"` mutes until turned back on. */
  mutedUntil?: null | string;
  notificationOverride?: NotificationMode | null;
  translationOverride?: null | TranslationMode;
}

export const updateConversationState = async (
  id: number,
  body: ConversationStatePatch,
) =>
  await send<ConversationSummary>({
    body,
    method: "patch",
    module: "conversations",
    params: { id },
    path: "/{id}/state",
  });

/** Use `reportRead` and `reportDelivered` of `client/acks` instead, except for an explicit "Mark as read". */
export const acknowledge = async (
  id: number,
  body: { deliveredSequence?: number; readSequence?: number },
) =>
  await send<{ lastReadSequence: number; unreadCount: number }>({
    body,
    method: "post",
    module: "conversations",
    params: { id },
    path: "/{id}/read",
  });

const conversationAction =
  (action: "accept" | "close" | "decline" | "reopen") => async (id: number) =>
    await send<Conversation>({
      method: "post",
      module: "conversations",
      params: { id },
      path: `/{id}/${action}`,
    });

export const acceptRequest = conversationAction("accept");
export const declineRequest = conversationAction("decline");
export const closeConversation = conversationAction("close");
export const reopenConversation = conversationAction("reopen");

// ---- messages --------------------------------------------------------------

/** At most one of the three; none of them is the newest page. */
export interface MessagesCursor {
  after?: number;
  around?: number;
  before?: number;
}

export const getMessages = async (
  conversationId: number,
  cursor: MessagesCursor & { limit?: number } = {},
  signal?: Read,
) =>
  await send<MessagePage>({
    method: "get",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}",
    query: { ...cursor },
    signal,
  });

export const getMessageChanges = async (
  conversationId: number,
  query: { from: number; since: number; to: number },
  signal?: Read,
) =>
  await send<MessageChanges>({
    method: "get",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}/changes",
    query,
    signal,
  });

export interface MessageSearchPage {
  nextCursor: null | string;
  people: ChatPeople;
  results: SearchResult[];
}

export const searchMessages = async (
  conversationId: number,
  query: { cursor?: null | string; q: string },
  signal?: Read,
) =>
  await send<MessageSearchPage>({
    method: "get",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}/search",
    query,
    signal,
  });

export const getPins = async (conversationId: number, signal?: Read) =>
  await send<{ messages: ChatMessage[]; people: ChatPeople }>({
    method: "get",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}/pins",
    signal,
  });

export type SharedKind = "file" | "image" | "link";
export interface SharedPage {
  items: {
    createdAt: string;
    file: ChatFile | null;
    messageId: number;
    senderId: null | number;
    sequence: number;
    url: null | string;
  }[];
  nextCursor: null | string;
  people: ChatPeople;
}

export const getShared = async (
  conversationId: number,
  query: { cursor?: null | string; kind: SharedKind },
  signal?: Read,
) =>
  await send<SharedPage>({
    method: "get",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}/shared",
    query,
    signal,
  });

export const sendChatMessage = async (
  conversationId: number,
  body: SendMessageInput,
) =>
  await send<ChatMessage>({
    body,
    method: "post",
    module: "messages",
    params: { conversationId },
    path: "/{conversationId}",
  });

interface MessageRef {
  conversationId: number;
  messageId: number;
}

export const editMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { body: RichTextDocument; version: number },
) =>
  await send<ChatMessage>({
    body,
    method: "patch",
    module: "messages",
    params: { conversationId, messageId },
    path: "/{conversationId}/{messageId}",
  });

/** `me` hides it for the viewer only; `all` removes it for everyone. */
export const deleteMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { reason?: string; scope: "all" | "me" },
) =>
  await send<undefined>({
    body,
    method: "delete",
    module: "messages",
    params: { conversationId, messageId },
    path: "/{conversationId}/{messageId}",
  });

export const setReaction = async (
  { conversationId, messageId }: MessageRef,
  { emoji, isOn }: { emoji: string; isOn: boolean },
) =>
  await send<{ reactions: ChatReaction[] }>({
    body: { emoji },
    method: isOn ? "put" : "delete",
    module: "messages",
    params: { conversationId, messageId },
    path: "/{conversationId}/{messageId}/reactions",
  });

export const setMessagePinned = async (
  { conversationId, messageId }: MessageRef,
  isPinned: boolean,
) =>
  await send<undefined>({
    method: isPinned ? "put" : "delete",
    module: "messages",
    params: { conversationId, messageId },
    path: "/{conversationId}/{messageId}/pin",
  });

/** To at most 5 conversations; `refused` lists the ones that did not get it. */
export const forwardMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { clientId: string; conversationIds: number[] },
) =>
  await send<{ refused: number[]; sent: number[] }>({
    body,
    method: "post",
    module: "messages",
    params: { conversationId, messageId },
    path: "/{conversationId}/{messageId}/forward",
  });

// ---- files -----------------------------------------------------------------

/** The address of a file's bytes; the server checks access on every read. */
export const chatFileUrl = (id: number, { download = false } = {}): string =>
  buildApiUrl({
    module: "files",
    params: { id },
    path: "/{id}",
    pluginId: manifest.id,
    query: download ? { download: "1" } : undefined,
  }).toString();

export { uploadChatFile } from "./upload";

export const deleteChatFile = async (id: number) =>
  await send<undefined>({
    method: "delete",
    module: "files",
    params: { id },
    path: "/{id}",
  });

// ---- groups ----------------------------------------------------------------

export const createGroup = async (body: {
  clientId: string;
  description?: string;
  memberIds: number[];
  name: string;
  shareHistory: boolean;
}) =>
  await send<Conversation>({
    body,
    method: "post",
    module: "groups",
    path: "/",
  });

export const updateGroup = async (
  id: number,
  body: {
    description?: null | string;
    name?: string;
    shareHistory?: boolean;
    version: number;
  },
) =>
  await send<Conversation>({
    body,
    method: "patch",
    module: "groups",
    params: { id },
    path: "/{id}",
  });

export const setGroupAvatar = async (id: number, file: File | null) => {
  const formData = new FormData();
  if (file) formData.set("file", file);

  return await send<unknown>({
    ...(file ? { formData } : {}),
    method: file ? "put" : "delete",
    module: "groups",
    params: { id },
    path: "/{id}/avatar",
  });
};

export const getGroupInvites = async (id: number, signal?: Read) =>
  await send<{ invites: GroupInvite[]; people: ChatPeople }>({
    method: "get",
    module: "groups",
    params: { id },
    path: "/{id}/invites",
    signal,
  });

export const inviteToGroup = async (id: number, userIds: number[]) =>
  await send<{ invited: number[]; refused: number[] }>({
    body: { userIds },
    method: "post",
    module: "groups",
    params: { id },
    path: "/{id}/invites",
  });

export const cancelInvite = async (id: number, inviteId: number) =>
  await send<undefined>({
    method: "delete",
    module: "groups",
    params: { id, inviteId },
    path: "/{id}/invites/{inviteId}",
  });

export const acceptInvite = async (inviteId: number) =>
  await send<Conversation>({
    method: "post",
    module: "groups",
    params: { inviteId },
    path: "/invites/{inviteId}/accept",
  });

export const declineInvite = async (inviteId: number) =>
  await send<undefined>({
    method: "post",
    module: "groups",
    params: { inviteId },
    path: "/invites/{inviteId}/decline",
  });

export const setMemberRole = async (
  id: number,
  userId: number,
  role: Exclude<MemberRole, "owner">,
) =>
  await send<undefined>({
    body: { role },
    method: "patch",
    module: "groups",
    params: { id, userId },
    path: "/{id}/members/{userId}",
  });

export const removeMember = async (id: number, userId: number) =>
  await send<undefined>({
    method: "delete",
    module: "groups",
    params: { id, userId },
    path: "/{id}/members/{userId}",
  });

export const leaveGroup = async (id: number) =>
  await send<undefined>({
    method: "post",
    module: "groups",
    params: { id },
    path: "/{id}/leave",
  });

export const transferGroup = async (id: number, userId: number) =>
  await send<Conversation>({
    body: { userId },
    method: "post",
    module: "groups",
    params: { id },
    path: "/{id}/transfer",
  });

export const deleteGroup = async (id: number) =>
  await send<undefined>({
    method: "delete",
    module: "groups",
    params: { id },
    path: "/{id}",
  });

// ---- global chat -----------------------------------------------------------

export const getGlobalChat = async (signal?: Read) =>
  await send<{ conversation: Conversation | null }>({
    method: "get",
    module: "global",
    path: "/",
    signal,
  });

export interface GlobalParticipants {
  onlineIds: number[];
  people: ChatPeople;
  total: number;
}

export const getGlobalParticipants = async (signal?: Read) =>
  await send<GlobalParticipants>({
    method: "get",
    module: "global",
    path: "/participants",
    signal,
  });

export const silenceMember = async (body: {
  minutes: number;
  reason: string;
  userId: number;
}) =>
  await send<unknown>({
    body,
    method: "post",
    module: "global",
    path: "/silences",
  });

export const unsilenceMember = async (userId: number) =>
  await send<undefined>({
    method: "delete",
    module: "global",
    params: { userId },
    path: "/silences/{userId}",
  });

// ---- scheduled -------------------------------------------------------------

export const getScheduled = async (conversationId?: number, signal?: Read) =>
  await send<{ scheduled: ScheduledMessage[] }>({
    method: "get",
    module: "scheduled",
    path: "/",
    query: { conversationId },
    signal,
  });

export const scheduleMessage = async (
  conversationId: number,
  body: {
    body: RichTextDocument;
    fileIds?: number[];
    replyToId?: null | number;
    sendAt: string;
    timeZone: string;
  },
) =>
  await send<ScheduledMessage>({
    body,
    method: "post",
    module: "scheduled",
    params: { conversationId },
    path: "/{conversationId}",
  });

export const updateScheduled = async (
  id: number,
  body: {
    body?: RichTextDocument;
    sendAt?: string;
    timeZone?: string;
    version: number;
  },
) =>
  await send<ScheduledMessage>({
    body,
    method: "patch",
    module: "scheduled",
    params: { id },
    path: "/{id}",
  });

export const cancelScheduled = async (id: number) =>
  await send<undefined>({
    method: "delete",
    module: "scheduled",
    params: { id },
    path: "/{id}",
  });

// ---- translation and summaries --------------------------------------------

export const translateMessages = async (
  conversationId: number,
  body: { force?: boolean; messageIds: number[]; targetLocale: string },
  signal?: Read,
) =>
  await send<z.infer<typeof zodTranslateResponse>>({
    body,
    method: "post",
    module: "ai",
    params: { conversationId },
    path: "/{conversationId}/translate",
    signal,
  });

export const summarizeUnread = async (
  conversationId: number,
  body: { afterSequence: number; locale: string },
  signal?: Read,
) =>
  await send<Summary>({
    body,
    method: "post",
    module: "ai",
    params: { conversationId },
    path: "/{conversationId}/summary",
    signal,
  });

export const getSummary = async (
  conversationId: number,
  query: { afterSequence: number; locale: string },
  signal?: Read,
) =>
  await send<{ summary: null | Summary }>({
    method: "get",
    module: "ai",
    params: { conversationId },
    path: "/{conversationId}/summary",
    query,
    signal,
  });

export const deleteSummary = async (conversationId: number, id: number) =>
  await send<undefined>({
    method: "delete",
    module: "ai",
    params: { conversationId, id },
    path: "/{conversationId}/summary/{id}",
  });

// ---- AdminCP ---------------------------------------------------------------

export type AdminChatsSettings = ChatsSettings & { revision: number };

export const getAdminSettings = async (signal?: Read) =>
  await send<AdminChatsSettings>({
    method: "get",
    module: "admin",
    path: "/settings",
    signal,
  });

export const updateAdminSettings = async (body: AdminChatsSettings) =>
  await send<AdminChatsSettings>({
    body,
    method: "put",
    module: "admin",
    path: "/settings",
  });

/** Kinds of files the site lets members send, for an `accept` attribute. */
export type { FileKind };
