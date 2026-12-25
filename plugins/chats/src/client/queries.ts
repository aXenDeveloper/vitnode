import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import {
  infiniteQueryOptions,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import {
  OPERATIONAL_STALE_TIME,
  RECORD_STALE_TIME,
} from "@vitnode/core/lib/query-freshness";

import type {
  ConversationSummary,
  InboxFilter,
  InboxPage,
} from "@/contract/conversations";
import type { ChatPeople, MessagePage } from "@/contract/messages";

import { manifest } from "@/manifest.gen";

import type {
  ContactPurpose,
  MembersPage,
  MessagesCursor,
  MessageSearchPage,
  SharedKind,
  SharedPage,
} from "./api";

import {
  getBadge,
  getContactState,
  getConversation,
  getGlobalChat,
  getGlobalParticipants,
  getGroupInvites,
  getInbox,
  getMembers,
  getMessages,
  getPins,
  getScheduled,
  getShared,
  getSummary,
  getViewerProfile,
  searchContacts,
  searchMessages,
} from "./api";
import { useViewerId } from "./viewer";

const root = [manifest.id] as const;
const viewer = (viewerId: number) => [...root, viewerId] as const;
const conversation = (viewerId: number, id: number) =>
  [...viewer(viewerId), "conversation", id] as const;

/**
 * Query keys of chats. A browser talks to one site, so its query client is the
 * site's; every key then names the viewer, and signing out drops them all.
 * `everythingOf` covers all that belongs to one conversation.
 */
export const chatsKeys = {
  all: root,
  badge: (viewerId: number) => [...viewer(viewerId), "badge"] as const,
  contact: (viewerId: number, userId: number) =>
    [...viewer(viewerId), "contact", userId] as const,
  contacts: (viewerId: number) => [...viewer(viewerId), "contacts"] as const,
  contactStates: (viewerId: number) =>
    [...viewer(viewerId), "contact"] as const,
  conversation: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "details"] as const,
  everythingOf: conversation,
  global: (viewerId: number) => [...viewer(viewerId), "global"] as const,
  globalParticipants: (viewerId: number) =>
    [...viewer(viewerId), "global-participants"] as const,
  inbox: (viewerId: number, filter: InboxFilter, search: string) =>
    [...viewer(viewerId), "inbox", filter, search] as const,
  inboxes: (viewerId: number) => [...viewer(viewerId), "inbox"] as const,
  invites: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "invites"] as const,
  members: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "members"] as const,
  pins: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "pins"] as const,
  profile: (viewerId: number) => [...viewer(viewerId), "profile"] as const,
  scheduled: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "scheduled"] as const,
  search: (viewerId: number, id: number, q: string) =>
    [...conversation(viewerId, id), "search", q] as const,
  shared: (viewerId: number, id: number, kind: SharedKind) =>
    [...conversation(viewerId, id), "shared", kind] as const,
  summaries: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "summary"] as const,
  /** Every loaded window of a history: the newest one and those opened by a jump. */
  threads: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "thread"] as const,
  translations: (viewerId: number, id: number) =>
    [...conversation(viewerId, id), "translations"] as const,
  viewer,
};

/** The app turns refetching on mount off; anything here that went stale must refetch. */
const LIVE = { refetchOnMount: true, refetchOnWindowFocus: true } as const;

/** The viewer's choices, limits and the site's switches. */
export const profileQueryOptions = (viewerId: number) =>
  queryOptions({
    queryFn: async ({ signal }) => await getViewerProfile(signal),
    queryKey: chatsKeys.profile(viewerId),
    refetchOnMount: true,
    staleTime: RECORD_STALE_TIME,
  });

/** The signed-in viewer's chats profile; disabled for guests. */
export const useViewerProfile = () => {
  const viewerId = useViewerId();

  return useQuery({
    ...profileQueryOptions(viewerId ?? 0),
    enabled: viewerId !== null,
  });
};

export const badgeQueryOptions = (viewerId: number) =>
  queryOptions({
    ...LIVE,
    queryFn: async ({ signal }) => await getBadge(signal),
    queryKey: chatsKeys.badge(viewerId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const inboxQueryOptions = ({
  filter,
  search = "",
  viewerId,
}: {
  filter: InboxFilter;
  search?: string;
  viewerId: number;
}) =>
  infiniteQueryOptions({
    ...LIVE,
    getNextPageParam: (page: InboxPage) => page.nextCursor,
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam, signal }) =>
      await getInbox({ cursor: pageParam, filter, search }, signal),
    queryKey: chatsKeys.inbox(viewerId, filter, search),
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** What any loaded inbox list knows of a conversation, for a name before it has loaded itself. */
export const cachedSummary = (
  queryClient: QueryClient,
  viewerId: number,
  conversationId: number,
): { conversation: ConversationSummary; people: ChatPeople } | undefined => {
  const lists = queryClient.getQueriesData<InfiniteData<InboxPage>>({
    queryKey: chatsKeys.inboxes(viewerId),
  });
  for (const page of lists.flatMap(([, data]) => data?.pages ?? [])) {
    const conversation = page.conversations.find(
      ({ id }) => id === conversationId,
    );
    if (conversation) return { conversation, people: page.people };
  }

  return undefined;
};

export const contactsQueryOptions = ({
  conversationId,
  purpose,
  search,
  viewerId,
}: {
  conversationId?: number;
  purpose: ContactPurpose;
  search: string;
  viewerId: number;
}) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await searchContacts({ conversationId, purpose, search }, signal),
    queryKey: [
      ...chatsKeys.contacts(viewerId),
      purpose,
      conversationId ?? null,
      search,
    ] as const,
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** Whether the viewer can write to a member, and the conversation they already have. */
export const contactStateQueryOptions = (viewerId: number, userId: number) =>
  queryOptions({
    queryFn: async ({ signal }) => await getContactState(userId, signal),
    queryKey: chatsKeys.contact(viewerId, userId),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const conversationQueryOptions = (viewerId: number, id: number) =>
  queryOptions({
    ...LIVE,
    queryFn: async ({ signal }) => await getConversation(id, signal),
    queryKey: chatsKeys.conversation(viewerId, id),
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const membersQueryOptions = (viewerId: number, id: number) =>
  infiniteQueryOptions({
    getNextPageParam: (page: MembersPage) => page.nextCursor,
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam, signal }) =>
      await getMembers(id, pageParam, signal),
    queryKey: chatsKeys.members(viewerId, id),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export type ThreadData = InfiniteData<MessagePage, MessagesCursor>;

/**
 * A window of a conversation's history, oldest page first. `anchor` is a
 * sequence to open around, or `null` for the newest messages: each is its own
 * cache entry. `fetchPreviousPage` loads older messages, `fetchNextPage` newer
 * ones. It never refetches by itself, which would lose the reader's place:
 * `syncThread` of `client/thread-cache` keeps it current.
 */
export const threadQueryOptions = ({
  anchor = null,
  conversationId,
  viewerId,
}: {
  anchor?: null | number;
  conversationId: number;
  viewerId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: MessagePage): MessagesCursor | undefined => {
      const last = page.messages.at(-1);

      return page.hasAfter && last ? { after: last.sequence } : undefined;
    },
    getPreviousPageParam: (page: MessagePage): MessagesCursor | undefined => {
      const first = page.messages[0];

      return page.hasBefore && first ? { before: first.sequence } : undefined;
    },
    initialPageParam: anchor === null ? {} : { around: anchor },
    queryFn: async ({ pageParam, signal }) =>
      await getMessages(conversationId, pageParam, signal),
    queryKey: [...chatsKeys.threads(viewerId, conversationId), anchor] as const,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });

export const messageSearchQueryOptions = ({
  conversationId,
  q,
  viewerId,
}: {
  conversationId: number;
  q: string;
  viewerId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: MessageSearchPage) => page.nextCursor,
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam, signal }) =>
      await searchMessages(conversationId, { cursor: pageParam, q }, signal),
    queryKey: chatsKeys.search(viewerId, conversationId, q),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const pinsQueryOptions = (viewerId: number, conversationId: number) =>
  queryOptions({
    queryFn: async ({ signal }) => await getPins(conversationId, signal),
    queryKey: chatsKeys.pins(viewerId, conversationId),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const sharedQueryOptions = ({
  conversationId,
  kind,
  viewerId,
}: {
  conversationId: number;
  kind: SharedKind;
  viewerId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: SharedPage) => page.nextCursor,
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam, signal }) =>
      await getShared(conversationId, { cursor: pageParam, kind }, signal),
    queryKey: chatsKeys.shared(viewerId, conversationId, kind),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const groupInvitesQueryOptions = (
  viewerId: number,
  conversationId: number,
) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await getGroupInvites(conversationId, signal),
    queryKey: chatsKeys.invites(viewerId, conversationId),
    refetchOnMount: true,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const scheduledQueryOptions = (
  viewerId: number,
  conversationId: number,
) =>
  queryOptions({
    ...LIVE,
    queryFn: async ({ signal }) => await getScheduled(conversationId, signal),
    queryKey: chatsKeys.scheduled(viewerId, conversationId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const summaryQueryOptions = ({
  afterSequence,
  conversationId,
  locale,
  viewerId,
}: {
  afterSequence: number;
  conversationId: number;
  locale: string;
  viewerId: number;
}) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await getSummary(conversationId, { afterSequence, locale }, signal),
    queryKey: [
      ...chatsKeys.summaries(viewerId, conversationId),
      afterSequence,
      locale,
    ] as const,
    staleTime: Infinity,
  });

/** The site's one public chat; `conversation: null` while it is turned off. */
export const globalChatQueryOptions = (viewerId: number) =>
  queryOptions({
    ...LIVE,
    queryFn: async ({ signal }) => await getGlobalChat(signal),
    queryKey: chatsKeys.global(viewerId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const globalParticipantsQueryOptions = (viewerId: number) =>
  queryOptions({
    ...LIVE,
    queryFn: async ({ signal }) => await getGlobalParticipants(signal),
    queryKey: chatsKeys.globalParticipants(viewerId),
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** Everyone the pages of a list name, by member id. */
export const peopleOf = (
  pages: readonly { people: ChatPeople }[] | undefined,
): ChatPeople => Object.assign({}, ...(pages ?? []).map(page => page.people));

/** Marks what lists conversations as out of date: the badge and every inbox list. */
export const refreshInbox = async (
  queryClient: QueryClient,
  viewerId: number,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: chatsKeys.badge(viewerId) }),
    queryClient.invalidateQueries({ queryKey: chatsKeys.inboxes(viewerId) }),
  ]);
};
