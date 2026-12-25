import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChatMessage, SendMessageInput } from "@/contract/messages";

import { threadQueryOptions } from "@/client/queries";
import { messagesOf } from "@/client/thread-cache";
import { bindViewer } from "@/client/viewer";
import {
  type ApiCall,
  body,
  CHAT,
  conversation,
  createBrowser,
  message,
  messagePage,
  profile,
  refusal,
  settle,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { useCooldown } from "../composer/cooldown";
import { clearOutbox, outboxKey, useOutgoing } from "./outbox";
import { useThreadActions } from "./use-thread-actions";

const SEND = `POST messages/${CHAT}`;
const { queryKey } = threadQueryOptions({
  conversationId: CHAT,
  viewerId: VIEWER,
});

/** The server's side of a send: one message per client id, whatever arrives. */
const createServer = () => {
  const stored: ChatMessage[] = [];

  return {
    accept: ({ body: input }: ApiCall) => {
      const { body: text, clientId } = input as SendMessageInput;
      const known = stored.find(item => item.clientId === clientId);
      if (known) return known;
      const next = message(stored.length + 2, {
        body: text,
        clientId,
        senderId: VIEWER,
      });
      stored.push(next);

      return next;
    },
    stored,
  };
};

const open = (kind: "direct" | "global" = "direct", slow = 0) => {
  const { queryClient, wrapper } = createBrowser();
  queryClient.setQueryData(queryKey, {
    pageParams: [{}],
    pages: [messagePage([message(1)])],
  });
  const { result } = renderHook(
    () => ({
      actions: useThreadActions({
        conversation: conversation({ kind }),
        profile: profile({ settings: { globalSlowModeSeconds: slow } }),
        viewerId: VIEWER,
      }),
      secondsLeft: useCooldown(CHAT),
      waiting: useOutgoing(outboxKey(VIEWER, CHAT)),
    }),
    { wrapper },
  );

  return {
    result,
    send: (text: string) => {
      act(() =>
        result.current.actions.send({
          body: body(text),
          context: null,
          files: [],
          replyTo: null,
        }),
      );
    },
    thread: () => messagesOf(queryClient.getQueryData(queryKey)),
  };
};
const sentIds = (calls: ApiCall[]) =>
  calls
    .filter(call => call.route === SEND)
    .map(call => (call.body as SendMessageInput).clientId);

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  bindViewer(VIEWER);
});

afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("retries a lost answer under the same id and ends with one message", async () => {
  const server = createServer();
  let isAnswerLost = true;
  const calls = stubApi({
    [SEND]: call => {
      const stored = server.accept(call);
      if (isAnswerLost) throw new TypeError("connection lost");

      return stored;
    },
  });
  const { result, send, thread } = open();

  send("hello");
  await settle();
  expect(result.current.waiting).toMatchObject([
    { error: { status: 0 }, status: "failed" },
  ]);

  isAnswerLost = false;
  act(() => result.current.actions.retry(result.current.waiting[0].clientId));
  await settle();

  const [first, second] = sentIds(calls);
  expect(second).toBe(first);
  expect(server.stored).toHaveLength(1);
  expect(result.current.waiting).toEqual([]);
  expect(thread().map(item => item.sequence)).toEqual([1, 2]);
});

it("sends one after the other, in the order written, under their own ids", async () => {
  const answers: (() => void)[] = [];
  const server = createServer();
  const calls = stubApi({
    [SEND]: async call => {
      await new Promise<void>(resolve => {
        answers.push(resolve);
      });

      return server.accept(call);
    },
  });
  const { result, send, thread } = open();

  send("first");
  send("second");
  await settle();
  expect(sentIds(calls)).toHaveLength(1);
  expect(result.current.waiting).toHaveLength(2);

  answers[0]();
  await settle();
  answers[1]();
  await settle();

  expect(new Set(sentIds(calls)).size).toBe(2);
  expect(thread().map(item => item.body)).toEqual(
    ["text 1", "first", "second"].map(body),
  );
});

it("does not send what was discarded, or what lost its conversation, before its turn", async () => {
  const answers: (() => void)[] = [];
  const calls = stubApi({
    [SEND]: async () => {
      await new Promise<void>(resolve => {
        answers.push(resolve);
      });

      return refusal(400, { code: "not_allowed" });
    },
  });
  const { result, send } = open();
  for (const text of ["first", "second", "third"]) send(text);
  await settle();

  act(() => result.current.actions.discard(result.current.waiting[1].clientId));
  act(() => clearOutbox(outboxKey(VIEWER, CHAT)));
  answers[0]();
  await settle();

  expect(sentIds(calls)).toHaveLength(1);
  expect(result.current.waiting).toEqual([]);
});

it("waits as long as the server says after a refusal", async () => {
  const retryAt = new Date(START.getTime() + 30_000).toISOString();
  stubApi({ [SEND]: () => refusal(429, { code: "slow_mode", retryAt }) });
  const { result, send } = open("global");

  send("hello");
  await settle();

  expect(result.current.secondsLeft).toBe(30);
  expect(result.current.waiting).toMatchObject([
    { error: { code: "slow_mode" }, status: "failed" },
  ]);
});

it("starts slow mode's wait after a post in the global chat only", async () => {
  const server = createServer();
  stubApi({ [SEND]: call => server.accept(call) });

  const direct = open("direct", 10);
  direct.send("hello");
  await settle();
  expect(direct.result.current.secondsLeft).toBe(0);

  const global = open("global", 10);
  global.send("hello");
  await settle();
  expect(global.result.current.secondsLeft).toBe(10);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(global.result.current.secondsLeft).toBe(0);
});

it("takes a reaction back when the server refuses it", async () => {
  const REACT = `PUT messages/${CHAT}/101/reactions`;
  let answer = () => {};
  stubApi({
    [REACT]: async () => {
      await new Promise<void>(resolve => {
        answer = resolve;
      });

      return refusal(400, { code: "not_allowed" });
    },
  });
  const { result, thread } = open();

  act(() => void result.current.actions.react(thread()[0], "👍"));
  await settle();
  expect(thread()[0].reactions).toEqual([
    { count: 1, emoji: "👍", mine: true },
  ]);

  answer();
  await settle();
  expect(thread()[0].reactions).toEqual([]);
});
