import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Conversation } from "@/contract/conversations";

import { registerSurface } from "@/client/focus";
import { bindViewer } from "@/client/viewer";
import {
  type ApiCall,
  CHAT,
  conversation,
  createBrowser,
  message,
  refusal,
  setLooking,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import type { MessageListHandle } from "./message-list";

import { useReadState } from "./use-read-state";

const READ = `POST conversations/${CHAT}/read`;
const history = [1, 2, 3, 4].map(sequence => message(sequence));
const unread = (change: Parameters<typeof conversation>[0] = {}) =>
  conversation({
    lastSequence: 4,
    unreadCount: 2,
    ...change,
    viewer: { lastReadSequence: 2, ...change.viewer },
  });
const readCalls = (calls: ApiCall[]) =>
  calls.filter(call => call.route === READ).map(call => call.body);

/** A thread on screen, with everything up to `seen` in its viewport. */
const open = (initial: Conversation, seen: null | number = 4) => {
  const list = { readThrough: () => seen } as MessageListHandle;
  const { wrapper } = createBrowser();

  return renderHook(
    ({ current, messages }) =>
      useReadState({
        conversation: current,
        listRef: { current: list },
        messages,
        viewerId: VIEWER,
      }),
    { initialProps: { current: initial, messages: history }, wrapper },
  );
};
const flush = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
};
const look = (isLooking: boolean) => {
  setLooking(isLooking);
  act(() => {
    window.dispatchEvent(new Event(isLooking ? "focus" : "blur"));
  });
};
let removeSurface = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("BroadcastChannel", undefined);
  setLooking(true);
  bindViewer(VIEWER);
  removeSurface = registerSurface({
    conversationId: CHAT,
    element: document.createElement("div"),
    kind: "direct",
  });
});

afterEach(() => {
  cleanup();
  removeSurface();
  bindViewer(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps the divider where it was while the thread is read", () => {
  stubApi({});
  const { rerender, result } = open(unread());
  expect(result.current).toMatchObject({ unreadAfter: 2, unreadCount: 2 });

  rerender({
    current: unread({ unreadCount: 0, viewer: { lastReadSequence: 4 } }),
    messages: history,
  });

  expect(result.current).toMatchObject({ unreadAfter: 2, unreadCount: 2 });
});

it("moves the divider to the end only once everything is read", () => {
  stubApi({});
  const { rerender, result } = open(unread());

  act(() => result.current.refreeze());
  expect(result.current.unreadAfter).toBe(2);

  rerender({
    current: unread({ viewer: { lastReadSequence: 4 } }),
    messages: history,
  });
  act(() => result.current.refreeze());
  rerender({
    current: unread({ lastSequence: 5, viewer: { lastReadSequence: 4 } }),
    messages: [...history, message(5)],
  });

  expect(result.current).toMatchObject({ unreadAfter: 4, unreadCount: 1 });
});

it("counts as read only what was on screen in a window in front", async () => {
  const calls = stubApi({ [READ]: { lastReadSequence: 3, unreadCount: 1 } });
  setLooking(false);
  open(unread(), 3);
  await flush();
  expect(readCalls(calls)).toEqual([]);

  look(true);
  await flush();

  expect(readCalls(calls)).toEqual([{ readSequence: 3 }]);
});

it("reports the position again after the request failed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  let isDown = true;
  const calls = stubApi({
    [READ]: () =>
      isDown
        ? refusal(503, { code: "unavailable" })
        : { lastReadSequence: 4, unreadCount: 0 },
  });
  open(unread());
  await flush();
  expect(readCalls(calls)).toHaveLength(1);

  isDown = false;
  look(false);
  look(true);
  await flush();

  expect(readCalls(calls)).toHaveLength(2);
});

it("clears a mark made by hand only when the conversation is looked at", () => {
  const STATE = `PATCH conversations/${CHAT}/state`;
  const calls = stubApi({ [STATE]: {} });
  const marked = () =>
    calls.filter(call => call.route === STATE).map(call => call.body);
  setLooking(false);
  open(unread({ viewer: { isMarkedUnread: true, lastReadSequence: 4 } }));
  expect(marked()).toEqual([]);

  look(true);

  expect(marked()).toEqual([{ isMarkedUnread: false }]);
});
