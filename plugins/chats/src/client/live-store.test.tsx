import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CHAT, PEER, VIEWER } from "@/tests/browser";

import {
  clearTyping,
  createTypingSignal,
  noteReceipt,
  noteTyping,
  setLiveConnection,
  useReceipts,
  useTyping,
} from "./live-store";
import { bindViewer } from "./viewer";

const typing = (userId: number, isTyping = true) =>
  act(() => noteTyping({ conversationId: CHAT, isTyping, userId }));
const typists = () => renderHook(() => useTyping(CHAT)).result;

beforeEach(() => {
  vi.useFakeTimers();
  bindViewer(VIEWER);
});

afterEach(() => {
  cleanup();
  setLiveConnection(null, null);
  bindViewer(null);
  vi.useRealTimers();
});

it("lets someone's typing run out when no more of it is heard", () => {
  const result = typists();
  typing(PEER);
  act(() => vi.advanceTimersByTime(3000));
  typing(PEER);

  act(() => vi.advanceTimersByTime(4999));
  expect(result.current).toEqual([PEER]);

  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toEqual([]);
});

it("keeps who else is typing when one stops or their message arrives", () => {
  const result = typists();
  for (const id of [2, 3, 4]) typing(id);

  typing(2, false);
  act(() => clearTyping(CHAT, 3));

  expect(result.current).toEqual([4]);
});

it("never moves a receipt back, however late an event arrives", () => {
  const loaded = [{ deliveredSequence: 4, readSequence: 2, userId: PEER }];
  const { result } = renderHook(() => useReceipts(CHAT, loaded));

  act(() => {
    for (const [deliveredSequence, readSequence] of [
      [6, 5],
      [5, 3],
    ]) {
      noteReceipt(CHAT, { deliveredSequence, readSequence, userId: PEER });
    }
  });

  expect(result.current).toEqual([
    { deliveredSequence: 6, readSequence: 5, userId: PEER },
  ]);
});

it("shows no receipt of a member who does not share them", () => {
  const { result } = renderHook(() => useReceipts(CHAT, []));

  act(() =>
    noteReceipt(CHAT, { deliveredSequence: 6, readSequence: 5, userId: PEER }),
  );

  expect(result.current).toEqual([]);
});

it("renews the member's own typing at most every three seconds", () => {
  const send = vi.fn();
  setLiveConnection("socket", send);
  const signal = createTypingSignal(CHAT);

  for (let key = 0; key < 31; key += 1) {
    signal.input();
    vi.advanceTimersByTime(100);
  }
  signal.stop();
  signal.stop();

  expect(send.mock.calls.map(([frame]) => frame)).toEqual([
    { conversationId: CHAT, isTyping: true, type: "typing" },
    { conversationId: CHAT, isTyping: true, type: "typing" },
    { conversationId: CHAT, isTyping: false, type: "typing" },
  ]);
});

it("sends no late typing for keys pressed without a connection", () => {
  const signal = createTypingSignal(CHAT);
  signal.input();
  const send = vi.fn();

  setLiveConnection("socket", send);
  signal.stop();

  expect(send).not.toHaveBeenCalled();
});
