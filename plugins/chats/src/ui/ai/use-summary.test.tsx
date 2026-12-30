import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Summary } from "@/contract/ai";

import { chatsKeys } from "@/client/queries";
import {
  type ApiCall,
  CHAT,
  conversation,
  createBrowser,
  profile,
  refusal,
  settle,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { isWorthSummary, useSummary } from "./use-summary";

const SUMMARY = `ai/${CHAT}/summary`;
const READ = `POST conversations/${CHAT}/read`;
const summary: Summary = {
  afterSequence: 3,
  content: { actions: [], decisions: [], questions: [], topics: [] },
  conversationId: CHAT,
  createdAt: START.toISOString(),
  from: START.toISOString(),
  id: 8,
  messageCount: 20,
  omittedCount: 0,
  sequences: {},
  throughSequence: 24,
  to: START.toISOString(),
};
const routes = (calls: ApiCall[]) => calls.map(call => call.route);

const open = async () => {
  const { queryClient, wrapper } = createBrowser();
  const key = chatsKeys.conversation(VIEWER, CHAT);
  queryClient.setQueryData(
    key,
    conversation({ lastSequence: 30, unreadCount: 27 }),
  );
  const { result } = renderHook(
    () =>
      useSummary({
        afterSequence: 3,
        conversationId: CHAT,
        isEnabled: true,
        viewerId: VIEWER,
      }),
    { wrapper },
  );
  await settle();

  return { read: () => queryClient.getQueryData(key), result };
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("offers a summary only from the number of unread messages the site set", () => {
  const site = profile({ settings: { summaryMinUnread: 10 } });

  expect([9, 10].map(count => isWorthSummary(site, count))).toEqual([
    false,
    true,
  ]);
  expect(isWorthSummary(undefined, 100)).toBe(false);
});

it("asks the provider only on request, and making or dismissing one reads nothing", async () => {
  const calls = stubApi({
    [`DELETE ${SUMMARY}/8`]: () => new Response(null, { status: 204 }),
    [`GET ${SUMMARY}`]: { summary: null },
    [`POST ${SUMMARY}`]: summary,
  });
  const { read, result } = await open();
  expect(routes(calls)).toEqual([`GET ${SUMMARY}`]);

  act(() => void result.current.generate());
  await settle();
  expect(result.current.summary).toEqual(summary);
  expect(calls.at(-1)?.body).toEqual({ afterSequence: 3, locale: "en" });

  act(() => void result.current.dismiss());
  await settle();
  expect(result.current.summary).toBeNull();
  expect(routes(calls)).not.toContain(READ);
  expect(read()).toMatchObject({ unreadCount: 27 });
});

it("marks as read only up to where the summary ends", async () => {
  const calls = stubApi({
    [`GET ${SUMMARY}`]: { summary },
    [READ]: { lastReadSequence: 24, unreadCount: 6 },
  });
  const { read, result } = await open();

  act(() => void result.current.markRead());
  await settle();

  expect(calls.at(-1)).toMatchObject({
    body: { readSequence: 24 },
    route: READ,
  });
  expect(read()).toMatchObject({
    unreadCount: 6,
    viewer: { lastReadSequence: 24 },
  });
});

it("keeps the reason when it fails, and forgets it when it is tried again", async () => {
  let isDown = true;
  stubApi({
    [`GET ${SUMMARY}`]: { summary: null },
    [`POST ${SUMMARY}`]: () =>
      isDown ? refusal(409, { code: "ai_consent" }) : summary,
  });
  const { result } = await open();

  act(() => void result.current.generate());
  await settle();
  expect(result.current).toMatchObject({
    error: { code: "ai_consent" },
    isGenerating: false,
    summary: null,
  });

  isDown = false;
  act(() => void result.current.generate());
  await settle();
  expect(result.current).toMatchObject({ error: null, summary });
});

it("shows neither a result nor an error after it was cancelled", async () => {
  let answer = () => {};
  stubApi({
    [`GET ${SUMMARY}`]: { summary: null },
    [`POST ${SUMMARY}`]: async () => {
      await new Promise<void>(resolve => {
        answer = resolve;
      });

      return summary;
    },
  });
  const { result } = await open();
  act(() => void result.current.generate());
  await settle();
  expect(result.current.isGenerating).toBe(true);

  act(() => result.current.cancel());
  answer();
  await settle();

  expect(result.current).toMatchObject({
    error: null,
    isGenerating: false,
    summary: null,
  });
});
