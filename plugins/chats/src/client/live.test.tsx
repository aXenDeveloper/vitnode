import type { QueryClient } from "@tanstack/react-query";

import {
  InfiniteQueryObserver,
  QueryObserver,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { VitNodeWebSocketProvider } from "@vitnode/core/ws/provider";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Summary } from "@/contract/ai";
import type { MessageChanges, MessagePage } from "@/contract/messages";

import {
  type ApiCall,
  body,
  CHAT,
  conversation,
  createBrowser,
  message,
  messagePage,
  PEER,
  refusal,
  setLooking,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";
import { type LiveSocket, stubSocket } from "@/tests/live-socket";

import type { IncomingMessage } from "./live";

import { readDraft, writeDraft } from "./drafts";
import { useChatsLive } from "./live";
import { useIsRevoked, useTyping } from "./live-store";
import {
  chatsKeys,
  globalChatQueryOptions,
  inboxQueryOptions,
  messageSearchQueryOptions,
  scheduledQueryOptions,
  summaryQueryOptions,
  threadQueryOptions,
} from "./queries";
import { messagesOf } from "./thread-cache";
import { bindViewer } from "./viewer";

const CHANGES = `GET messages/${CHAT}/changes`;
const INBOX = "GET inbox";
const threadOptions = threadQueryOptions({
  conversationId: CHAT,
  viewerId: VIEWER,
});
const inboxOptions = inboxQueryOptions({ filter: "all", viewerId: VIEWER });

let socket: LiveSocket;
/** The history the server has now; its counter is the number of messages. */
let server: MessagePage;
let calls: ApiCall[];
const onIncoming = vi.fn<(message: IncomingMessage) => void>();

const changes = (call: ApiCall): MessageChanges => ({
  keptFrom: 0,
  messages: server.messages.filter(
    item => item.version > 1 || item.sequence > Number(call.query.since),
  ),
  mutation: server.mutation,
  people: {},
  removedIds: [],
  reset: false,
});
const receive = (sequence: number) => {
  server = messagePage([...server.messages, message(sequence)], {
    mutation: sequence,
  });
};
const announce = (sequence: number, actorId = PEER) => {
  socket.push({
    conversationId: CHAT,
    incoming: {
      actorId,
      isMention: false,
      kind: "direct",
      messageId: 100 + sequence,
      sentAt: START.toISOString(),
    },
    mutation: sequence,
    type: "messages",
  });
};
const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const count = (route: string) =>
  calls.filter(call => call.route === route).length;
const shown = (queryClient: QueryClient) =>
  messagesOf(queryClient.getQueryData(threadOptions.queryKey)).map(
    item => item.sequence,
  );

const Live = () => {
  useChatsLive({ onIncoming, viewerId: VIEWER });
  useInfiniteQuery(inboxOptions);

  return null;
};
const Thread = () => {
  useInfiniteQuery(threadOptions);

  return null;
};

/** A tab with the inbox loaded, and the conversation's thread on screen or not. */
const mount = async (hasThread = true) => {
  const { queryClient, wrapper: Wrapper } = createBrowser();
  const page = (isOpen: boolean) => (
    <Wrapper>
      <VitNodeWebSocketProvider>
        <Live />
        {isOpen ? <Thread /> : null}
      </VitNodeWebSocketProvider>
    </Wrapper>
  );
  const { rerender } = render(page(hasThread));
  await wait(0);
  socket.open();
  await wait(2000);
  const pageReads = count(`GET messages/${CHAT}`);
  calls.length = 0;

  return {
    pageReads,
    queryClient,
    showThread: (isOpen: boolean) => rerender(page(isOpen)),
  };
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  setLooking(true);
  bindViewer(VIEWER);
  onIncoming.mockClear();
  server = messagePage([message(1)]);
  socket = stubSocket();
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: {
      conversations: [],
      invites: [],
      nextCursor: null,
      people: {},
    },
  });
});

afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("reads a new message over HTTP and hands it on for an alert", async () => {
  const { queryClient } = await mount();
  receive(2);

  announce(2);
  await wait(0);

  expect(shown(queryClient)).toEqual([1, 2]);
  expect(onIncoming).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ actorId: PEER, conversationId: CHAT }),
  );
});

it("never alerts about the member's own message from another tab", async () => {
  await mount();

  announce(2, VIEWER);

  expect(onIncoming).not.toHaveBeenCalled();
});

it("ends with one of each message, in order, from repeated and late events", async () => {
  const { queryClient } = await mount();
  for (const sequence of [2, 3, 4]) receive(sequence);

  for (const sequence of [4, 2, 3, 4, 4]) announce(sequence);
  await wait(3000);

  expect(shown(queryClient)).toEqual([1, 2, 3, 4]);
  // One request, and one more for what came during it.
  expect(count(CHANGES)).toBe(2);
});

it("reads the inbox once for a burst of events, and regularly in a long one", async () => {
  await mount(false);

  for (let sequence = 2; sequence < 12; sequence += 1) announce(sequence);
  await wait(300);
  expect(count(INBOX)).toBe(1);

  for (let round = 0; round < 30; round += 1) {
    announce(12 + round);
    await wait(100);
  }
  expect(count(INBOX)).toBeGreaterThanOrEqual(2);
  expect(count(INBOX)).toBeLessThanOrEqual(4);
});

it("catches up on what was missed while the connection was down", async () => {
  const { queryClient } = await mount();
  socket.drop();
  receive(2);
  server.messages[0] = message(1, { body: body("edited"), version: 2 });

  await wait(1500);
  socket.open();
  await wait(0);

  expect(shown(queryClient)).toEqual([1, 2]);
  expect(
    messagesOf(queryClient.getQueryData(threadOptions.queryKey))[0].version,
  ).toBe(2);
});

it("reads the loaded pages again after the connection was down, not on the first one", async () => {
  server = messagePage([message(2)], { mutation: 2 });
  const { pageReads, queryClient } = await mount();
  expect(pageReads).toBe(1);
  socket.drop();
  // Someone unblocked on another device: no message changed.
  server = messagePage([message(1), message(2)], { mutation: 2 });

  await wait(1500);
  socket.open();
  await wait(0);

  expect(shown(queryClient)).toEqual([1, 2]);
});

it("asks now and then without a socket, but not in a hidden tab", async () => {
  await mount();
  socket.drop();
  calls.length = 0;
  setLooking(false);
  await wait(500);
  // The browser keeps trying to connect; the test never lets it.
  await wait(45_000);
  expect(count(CHANGES)).toBe(0);

  setLooking(true);
  await wait(20_000);
  expect(count(CHANGES)).toBeGreaterThan(0);
});

it("catches a thread up when it is shown again, not while it is hidden", async () => {
  const { queryClient, showThread } = await mount();
  showThread(false);
  receive(2);

  announce(2);
  await wait(0);
  expect(count(CHANGES)).toBe(0);

  showThread(true);
  await wait(0);
  expect(shown(queryClient)).toEqual([1, 2]);
});

it("drops everything loaded of a conversation the member lost", async () => {
  const { queryClient, showThread } = await mount();
  queryClient.setQueryData(
    chatsKeys.conversation(VIEWER, CHAT),
    conversation(),
  );
  queryClient.setQueryData(chatsKeys.pins(VIEWER, CHAT), [message(1)]);
  writeDraft({ conversationId: CHAT }, { body: body("draft") });
  const { result } = renderHook(() => useIsRevoked(CHAT));

  socket.push({ conversationId: CHAT, type: "revoked" });
  expect(result.current).toBe(true);
  // What the thread does as soon as it is revoked.
  showThread(false);
  await wait(0);

  expect(
    queryClient
      .getQueryCache()
      .findAll({ queryKey: chatsKeys.everythingOf(VIEWER, CHAT) }),
  ).toEqual([]);
  expect(readDraft({ conversationId: CHAT })).toBeNull();
});

it("treats a refused catch-up as lost access, and a failed one as not", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await mount();
  const { result } = renderHook(() => useIsRevoked(CHAT));

  stubApi({ [CHANGES]: () => refusal(503, { code: "unavailable" }) });
  announce(2);
  await wait(0);
  expect(result.current).toBe(false);

  stubApi({ [CHANGES]: () => refusal(404, { code: "not_found" }) });
  announce(3);
  await wait(0);
  expect(result.current).toBe(true);

  // Invited again.
  socket.push({ conversationId: CHAT, type: "conversation" });
  expect(result.current).toBe(false);
});

it("ends someone's typing when their message arrives, and ignores the member's own", async () => {
  await mount();
  const { result } = renderHook(() => useTyping(CHAT));
  const type = (userId: number) => {
    socket.push({
      conversationId: CHAT,
      expiresAt: START.toISOString(),
      isTyping: true,
      type: "typing",
      userId,
    });
  };

  type(PEER);
  type(VIEWER);
  expect(result.current).toEqual([PEER]);

  announce(2);
  expect(result.current).toEqual([]);
});

it("reads the inbox again when the member read a conversation elsewhere", async () => {
  await mount(false);

  socket.push({
    conversationId: CHAT,
    deliveredSequence: 1,
    readSequence: 1,
    type: "receipt",
    userId: VIEWER,
  });
  await wait(300);

  expect(count(INBOX)).toBe(1);
});

it("checks a summary on screen again when messages change, and only then", async () => {
  const route = `GET ai/${CHAT}/summary`;
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    [route]: { summary: null },
  });
  const { queryClient } = await mount();
  const options = summaryQueryOptions({
    afterSequence: 0,
    conversationId: CHAT,
    locale: "en",
    viewerId: VIEWER,
  });
  const observer = new QueryObserver(queryClient, options);
  const stop = observer.subscribe(() => undefined);
  await wait(0);
  expect(count(route)).toBe(1);

  announce(2);
  await wait(2000);
  expect(count(route)).toBe(1);

  queryClient.setQueryData(options.queryKey, { summary: { id: 4 } as Summary });
  announce(3);
  await wait(2000);
  expect(count(route)).toBe(2);
  expect(observer.getCurrentResult().data).toEqual({ summary: null });

  // What happened while the connection was down is never announced.
  queryClient.setQueryData(options.queryKey, { summary: { id: 5 } as Summary });
  socket.drop();
  await wait(5000);
  socket.open();
  await wait(2000);
  expect(observer.getCurrentResult().data).toEqual({ summary: null });
  stop();
});

it("reads the loaded pages again when what the member may see changed", async () => {
  const { queryClient } = await mount();
  // Someone unblocked: an old message comes back without having changed.
  server = messagePage([message(1), message(2)], { mutation: 2 });
  socket.push({
    conversationId: CHAT,
    mutation: 2,
    reload: true,
    type: "messages",
  });
  await wait(0);

  expect(shown(queryClient)).toEqual([1, 2]);
});

it("reads an open search again when messages change", async () => {
  const route = `GET messages/${CHAT}/search`;
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    [route]: { nextCursor: null, people: {}, results: [] },
  });
  const { queryClient } = await mount();
  const stop = new InfiniteQueryObserver(
    queryClient,
    messageSearchQueryOptions({
      conversationId: CHAT,
      q: "text",
      viewerId: VIEWER,
    }),
  ).subscribe(() => undefined);
  await wait(0);
  expect(count(route)).toBe(1);

  announce(2);
  await wait(2000);

  expect(count(route)).toBe(2);
  stop();
});

it("shows the global chat again once the site turned it back on", async () => {
  let isOn = false;
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    "GET global": () => ({
      conversation: isOn ? conversation({ kind: "global" }) : null,
    }),
  });
  const { queryClient } = await mount();
  const stop = new QueryObserver(
    queryClient,
    globalChatQueryOptions(VIEWER),
  ).subscribe(() => undefined);
  const { result } = renderHook(() => useIsRevoked(CHAT));

  socket.push({ conversationId: CHAT, type: "revoked" });
  socket.push({ type: "settings" });
  await wait(500);
  expect(result.current).toBe(true);

  isOn = true;
  socket.push({ type: "settings" });
  await wait(500);
  expect(result.current).toBe(false);
  stop();
});

it("opens a private chat again once the account may use chats again", async () => {
  let isAllowed = false;
  const route = `GET conversations/${CHAT}`;
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    [route]: () =>
      isAllowed ? conversation() : refusal(404, { code: "not_found" }),
  });
  await mount();
  const { result } = renderHook(() => useIsRevoked(CHAT));
  socket.push({ conversationId: CHAT, type: "revoked" });
  await wait(100);

  socket.push({ type: "account" });
  await wait(500);
  expect(count(route)).toBe(1);
  expect(result.current).toBe(true);

  isAllowed = true;
  socket.push({ type: "account" });
  await wait(500);
  expect(result.current).toBe(false);
});

it("catches up with the global chat when its panel opens again", async () => {
  calls = stubApi({
    [`GET messages/${CHAT}`]: () => server,
    [CHANGES]: changes,
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    "GET global": { conversation: conversation({ kind: "global" }) },
  });
  const { queryClient } = await mount();
  await queryClient.query(globalChatQueryOptions(VIEWER));
  await queryClient.infiniteQuery(threadOptions);
  const before = count(CHANGES);

  const stop = new InfiniteQueryObserver(queryClient, threadOptions).subscribe(
    () => undefined,
  );
  await wait(500);
  expect(count(CHANGES)).toBe(before);

  socket.push({ type: "global.joined" });
  await wait(500);
  expect(count(CHANGES)).toBe(before + 1);
  stop();
});

it("reads the open list of scheduled messages again when it changed elsewhere", async () => {
  calls = stubApi({
    [`GET conversations/${CHAT}`]: conversation(),
    [INBOX]: { conversations: [], invites: [], nextCursor: null, people: {} },
    "GET scheduled": { people: {}, scheduled: [] },
  });
  const { queryClient } = await mount();
  const stop = new QueryObserver(
    queryClient,
    scheduledQueryOptions(VIEWER, CHAT),
  ).subscribe(() => undefined);
  await wait(100);
  expect(count("GET scheduled")).toBe(1);

  socket.push({ conversationId: CHAT, type: "conversation" });
  await wait(500);
  expect(count("GET scheduled")).toBe(2);

  // Nobody tells it what changed while the connection was gone.
  socket.drop();
  await wait(100);
  socket.open();
  await wait(500);
  expect(count("GET scheduled")).toBe(3);
  stop();
});
