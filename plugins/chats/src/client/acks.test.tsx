import type { InfiniteData } from "@tanstack/react-query";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Conversation, InboxPage } from "@/contract/conversations";

import {
  type ApiCall,
  CHAT,
  conversation,
  createBrowser,
  refusal,
  setLooking,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { bindAcks, reportDelivered, reportRead } from "./acks";
import { chatsKeys } from "./queries";
import { bindViewer } from "./viewer";

const READ = `POST conversations/${CHAT}/read`;
const readTo = (sequence: number, unreadCount = 0) => ({
  lastReadSequence: sequence,
  unreadCount,
});
const bodies = (calls: ApiCall[]) => calls.map(call => call.body);
const flush = async () => {
  await vi.advanceTimersByTimeAsync(700);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("BroadcastChannel", undefined);
  setLooking(true);
  bindViewer(VIEWER);
});

afterEach(() => {
  bindAcks(null);
  bindViewer(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("sends one request for everything seen in a short while", async () => {
  const calls = stubApi({ [READ]: readTo(7) });

  reportDelivered(CHAT, 5);
  for (const sequence of [5, 7, 6]) reportRead(CHAT, sequence);
  await flush();

  expect(bodies(calls)).toEqual([{ deliveredSequence: 5, readSequence: 7 }]);
});

it("does not send again, or move back, what the server already knows", async () => {
  const calls = stubApi({ [READ]: readTo(7) });
  reportRead(CHAT, 7);
  await flush();

  reportRead(CHAT, 7);
  reportRead(CHAT, 3);
  await flush();

  expect(calls).toHaveLength(1);
});

it("reports nothing as read while the window is not looked at", async () => {
  const calls = stubApi({ [READ]: readTo(7) });
  setLooking(false);

  reportRead(CHAT, 7);
  reportDelivered(CHAT, 7);
  await flush();

  expect(bodies(calls)).toEqual([{ deliveredSequence: 7 }]);
});

it("sends a position again after a request that failed", async () => {
  let isDown = true;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const calls = stubApi({
    [READ]: () => (isDown ? refusal(503, { code: "unavailable" }) : readTo(7)),
  });
  reportRead(CHAT, 7);
  await flush();

  isDown = false;
  reportRead(CHAT, 7);
  await flush();

  expect(calls).toHaveLength(2);
});

it("puts the server's count into the inbox row and the conversation", async () => {
  stubApi({ [READ]: readTo(7, 2) });
  const { queryClient } = createBrowser();
  bindAcks(queryClient);
  const row = conversation({ lastSequence: 9, unreadCount: 9 });
  const inbox = chatsKeys.inbox(VIEWER, "all", "");
  const page = {
    conversations: [row],
    invites: [],
    nextCursor: null,
    people: {},
  };
  queryClient.setQueryData<InfiniteData<InboxPage>>(inbox, {
    pageParams: [null],
    pages: [page],
  });
  queryClient.setQueryData(chatsKeys.conversation(VIEWER, CHAT), row);

  reportRead(CHAT, 7);
  await flush();

  const expected = { unreadCount: 2, viewer: { lastReadSequence: 7 } };
  expect(
    queryClient.getQueryData<InfiniteData<InboxPage>>(inbox)?.pages[0]
      .conversations[0],
  ).toMatchObject(expected);
  expect(
    queryClient.getQueryData<Conversation>(
      chatsKeys.conversation(VIEWER, CHAT),
    ),
  ).toMatchObject(expected);
});

it("never sends one account's position for the next", async () => {
  const calls = stubApi({ [READ]: readTo(7) });
  reportRead(CHAT, 7);

  bindViewer(9);
  await flush();
  expect(calls).toEqual([]);

  // Nor does it believe that the next one has read as far.
  reportRead(CHAT, 4);
  await flush();
  expect(bodies(calls)).toEqual([{ readSequence: 4 }]);
});
