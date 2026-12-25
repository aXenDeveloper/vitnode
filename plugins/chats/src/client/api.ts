import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { buildApiUrl } from "@vitnode/core/lib/fetcher/raw";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type { ConversationMember, InboxFilter } from "@/contract/conversations";
import type {
  ChatFile,
  ChatPeople,
  SearchResult,
  SendMessageInput,
} from "@/contract/messages";
import type { ChatsPreferences } from "@/contract/settings";
import type {
  FileKind,
  MemberRole,
  NotificationMode,
  TranslationMode,
} from "@/contract/values";

import { MESSAGES_PAGE_SIZE } from "@/contract/values";
import { manifest } from "@/manifest.gen";

import { answerOf, chatsCall } from "./transport";

/**
 * Every chats route the browser calls, one typed function each. All of them
 * throw a `ChatsRequestError` when the server refuses or cannot be reached.
 */

export { ChatsRequestError, isGone } from "./transport";

type Read = AbortSignal | undefined;

// ---- account ---------------------------------------------------------------

export const getViewerProfile = async (signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      method: "get",
      module: "account",
      path: "/profile",
      plugin: manifest.id,
    }),
  );

export const updatePreferences = async (body: Partial<ChatsPreferences>) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "patch",
      module: "account",
      path: "/preferences",
      plugin: manifest.id,
    }),
  );

// ---- inbox -----------------------------------------------------------------

export const getInbox = async (
  query: { cursor?: null | string; filter: InboxFilter; search?: string },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: {
        query: {
          ...query,
          cursor: query.cursor ?? undefined,
          search: query.search === "" ? undefined : query.search,
        },
      },
      method: "get",
      module: "inbox",
      path: "/",
      plugin: manifest.id,
    }),
  );

export const getBadge = async (signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      method: "get",
      module: "inbox",
      path: "/badge",
      plugin: manifest.id,
    }),
  );

export type ContactPurpose = "direct" | "group";

/** Members the viewer may write to or invite; at most 20. */
export const searchContacts = async (
  query: { conversationId?: number; purpose: ContactPurpose; search: string },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { query },
      method: "get",
      module: "inbox",
      path: "/contacts",
      plugin: manifest.id,
    }),
  );

export const getContactState = async (userId: number, signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { userId } },
      method: "get",
      module: "inbox",
      path: "/contacts/{userId}",
      plugin: manifest.id,
    }),
  );

// ---- conversations ---------------------------------------------------------

/** Sends the first message; the server creates the conversation with it. */
export const startDirect = async (body: {
  message: SendMessageInput;
  userId: number;
}) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "post",
      module: "conversations",
      path: "/direct",
      plugin: manifest.id,
    }),
  );

export const getConversation = async (id: number, signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { id } },
      method: "get",
      module: "conversations",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { id }, query: { cursor: cursor ?? undefined } },
      method: "get",
      module: "conversations",
      path: "/{id}/members",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { id } },
      method: "patch",
      module: "conversations",
      path: "/{id}/state",
      plugin: manifest.id,
    }),
  );

/** Use `reportRead` and `reportDelivered` of `client/acks` instead, except for an explicit "Mark as read". */
export const acknowledge = async (
  id: number,
  body: { deliveredSequence?: number; readSequence?: number },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { id } },
      method: "post",
      module: "conversations",
      path: "/{id}/read",
      plugin: manifest.id,
    }),
  );

export const acceptRequest = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "post",
      module: "conversations",
      path: "/{id}/accept",
      plugin: manifest.id,
    }),
  );

export const declineRequest = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "post",
      module: "conversations",
      path: "/{id}/decline",
      plugin: manifest.id,
    }),
  );

export const closeConversation = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "post",
      module: "conversations",
      path: "/{id}/close",
      plugin: manifest.id,
    }),
  );

export const reopenConversation = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "post",
      module: "conversations",
      path: "/{id}/reopen",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: {
        params: { conversationId },
        query: { limit: MESSAGES_PAGE_SIZE, ...cursor },
      },
      method: "get",
      module: "messages",
      path: "/{conversationId}",
      plugin: manifest.id,
    }),
  );

export const getMessageChanges = async (
  conversationId: number,
  query: { from: number; since: number; to: number },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { conversationId }, query },
      method: "get",
      module: "messages",
      path: "/{conversationId}/changes",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: {
        params: { conversationId },
        query: { ...query, cursor: query.cursor ?? undefined },
      },
      method: "get",
      module: "messages",
      path: "/{conversationId}/search",
      plugin: manifest.id,
    }),
  );

export const getPins = async (conversationId: number, signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { conversationId } },
      method: "get",
      module: "messages",
      path: "/{conversationId}/pins",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: {
        params: { conversationId },
        query: { ...query, cursor: query.cursor ?? undefined },
      },
      method: "get",
      module: "messages",
      path: "/{conversationId}/shared",
      plugin: manifest.id,
    }),
  );

export const sendChatMessage = async (
  conversationId: number,
  body: SendMessageInput,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { conversationId } },
      method: "post",
      module: "messages",
      path: "/{conversationId}",
      plugin: manifest.id,
    }),
  );

interface MessageRef {
  conversationId: number;
  messageId: number;
}

export const editMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { body: RichTextDocument; version: number },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { conversationId, messageId } },
      method: "patch",
      module: "messages",
      path: "/{conversationId}/{messageId}",
      plugin: manifest.id,
    }),
  );

/** `me` hides it for the viewer only; `all` removes it for everyone. */
export const deleteMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { reason?: string; scope: "all" | "me" },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { conversationId, messageId } },
      method: "delete",
      module: "messages",
      path: "/{conversationId}/{messageId}",
      plugin: manifest.id,
    }),
  );

export const setReaction = async (
  { conversationId, messageId }: MessageRef,
  { emoji, isOn }: { emoji: string; isOn: boolean },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body: { emoji }, params: { conversationId, messageId } },
      method: isOn ? "put" : "delete",
      module: "messages",
      path: "/{conversationId}/{messageId}/reactions",
      plugin: manifest.id,
    }),
  );

export const setMessagePinned = async (
  { conversationId, messageId }: MessageRef,
  isPinned: boolean,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { conversationId, messageId } },
      method: isPinned ? "put" : "delete",
      module: "messages",
      path: "/{conversationId}/{messageId}/pin",
      plugin: manifest.id,
    }),
  );

/** To at most 5 conversations; `refused` lists the ones that did not get it. */
export const forwardMessage = async (
  { conversationId, messageId }: MessageRef,
  body: { clientId: string; conversationIds: number[] },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { conversationId, messageId } },
      method: "post",
      module: "messages",
      path: "/{conversationId}/{messageId}/forward",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "delete",
      module: "files",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

// ---- groups ----------------------------------------------------------------

export const createGroup = async (body: {
  clientId: string;
  description?: string;
  memberIds: number[];
  name: string;
  shareHistory: boolean;
}) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "post",
      module: "groups",
      path: "/",
      plugin: manifest.id,
    }),
  );

export const updateGroup = async (
  id: number,
  body: {
    description?: null | string;
    name?: string;
    shareHistory?: boolean;
    version: number;
  },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { id } },
      method: "patch",
      module: "groups",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

export const setGroupAvatar = async (id: number, file: File | null) => {
  const formData = new FormData();
  if (file) formData.set("file", file);

  return await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      ...(file ? { formData } : {}),
      method: file ? "put" : "delete",
      module: "groups",
      path: "/{id}/avatar",
      plugin: manifest.id,
    }),
  );
};

export const getGroupInvites = async (id: number, signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { id } },
      method: "get",
      module: "groups",
      path: "/{id}/invites",
      plugin: manifest.id,
    }),
  );

export const inviteToGroup = async (id: number, userIds: number[]) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body: { userIds }, params: { id } },
      method: "post",
      module: "groups",
      path: "/{id}/invites",
      plugin: manifest.id,
    }),
  );

export const cancelInvite = async (id: number, inviteId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id, inviteId } },
      method: "delete",
      module: "groups",
      path: "/{id}/invites/{inviteId}",
      plugin: manifest.id,
    }),
  );

export const acceptInvite = async (inviteId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { inviteId } },
      method: "post",
      module: "groups",
      path: "/invites/{inviteId}/accept",
      plugin: manifest.id,
    }),
  );

export const declineInvite = async (inviteId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { inviteId } },
      method: "post",
      module: "groups",
      path: "/invites/{inviteId}/decline",
      plugin: manifest.id,
    }),
  );

export const setMemberRole = async (
  id: number,
  userId: number,
  role: Exclude<MemberRole, "owner">,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body: { role }, params: { id, userId } },
      method: "patch",
      module: "groups",
      path: "/{id}/members/{userId}",
      plugin: manifest.id,
    }),
  );

export const removeMember = async (id: number, userId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id, userId } },
      method: "delete",
      module: "groups",
      path: "/{id}/members/{userId}",
      plugin: manifest.id,
    }),
  );

export const leaveGroup = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "post",
      module: "groups",
      path: "/{id}/leave",
      plugin: manifest.id,
    }),
  );

export const transferGroup = async (id: number, userId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body: { userId }, params: { id } },
      method: "post",
      module: "groups",
      path: "/{id}/transfer",
      plugin: manifest.id,
    }),
  );

export const deleteGroup = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "delete",
      module: "groups",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

// ---- global chat -----------------------------------------------------------

export const getGlobalChat = async (signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      method: "get",
      module: "global",
      path: "/",
      plugin: manifest.id,
    }),
  );

export const getGlobalParticipants = async (signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      method: "get",
      module: "global",
      path: "/participants",
      plugin: manifest.id,
    }),
  );

export const silenceMember = async (body: {
  minutes: number;
  reason: string;
  userId: number;
}) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "post",
      module: "global",
      path: "/silences",
      plugin: manifest.id,
    }),
  );

export const unsilenceMember = async (userId: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { userId } },
      method: "delete",
      module: "global",
      path: "/silences/{userId}",
      plugin: manifest.id,
    }),
  );

// ---- scheduled -------------------------------------------------------------

export const getScheduled = async (conversationId?: number, signal?: Read) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { query: { conversationId } },
      method: "get",
      module: "scheduled",
      path: "/",
      plugin: manifest.id,
    }),
  );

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
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { conversationId } },
      method: "post",
      module: "scheduled",
      path: "/{conversationId}",
      plugin: manifest.id,
    }),
  );

export const updateScheduled = async (
  id: number,
  body: {
    body?: RichTextDocument;
    sendAt?: string;
    timeZone?: string;
    version: number;
  },
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body, params: { id } },
      method: "patch",
      module: "scheduled",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

export const cancelScheduled = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "delete",
      module: "scheduled",
      path: "/{id}",
      plugin: manifest.id,
    }),
  );

// ---- translation and summaries --------------------------------------------

export const translateMessages = async (
  conversationId: number,
  body: { force?: boolean; messageIds: number[]; targetLocale: string },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { body: { force: false, ...body }, params: { conversationId } },
      method: "post",
      module: "ai",
      path: "/{conversationId}/translate",
      plugin: manifest.id,
    }),
  );

export const summarizeUnread = async (
  conversationId: number,
  body: { afterSequence: number; locale: string },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { body, params: { conversationId } },
      method: "post",
      module: "ai",
      path: "/{conversationId}/summary",
      plugin: manifest.id,
    }),
  );

export const getSummary = async (
  conversationId: number,
  query: { afterSequence: number; locale: string },
  signal?: Read,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: { params: { conversationId }, query },
      method: "get",
      module: "ai",
      path: "/{conversationId}/summary",
      plugin: manifest.id,
    }),
  );

export const deleteSummary = async (conversationId: number, id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { conversationId, id } },
      method: "delete",
      module: "ai",
      path: "/{conversationId}/summary/{id}",
      plugin: manifest.id,
    }),
  );

/** Kinds of files the site lets members send, for an `accept` attribute. */
export type { FileKind };
