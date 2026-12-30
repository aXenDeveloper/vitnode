import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { writeScrollAnchor } from "@/client/drafts";
import { threadQueryOptions } from "@/client/queries";
import { bindViewer } from "@/client/viewer";
import {
  CHAT,
  conversation,
  createBrowser,
  message,
  messagePage,
  settle,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { useThreadHistory } from "./use-thread-history";

const read = conversation({
  lastSequence: 90,
  viewer: { ...conversation().viewer, lastReadSequence: 90 },
});
const open = (loaded: null | number | undefined) => {
  const { queryClient, wrapper } = createBrowser();
  if (loaded !== undefined) {
    queryClient.setQueryData(
      threadQueryOptions({
        anchor: loaded,
        conversationId: CHAT,
        viewerId: VIEWER,
      }).queryKey,
      { pageParams: [{}], pages: [messagePage([message(20), message(21)])] },
    );
  }

  return renderHook(
    () => useThreadHistory({ conversation: read, viewerId: VIEWER }),
    { wrapper },
  ).result;
};

beforeEach(() => {
  vi.useFakeTimers();
  bindViewer(VIEWER);
  writeScrollAnchor(CHAT, {
    messageId: 121,
    offset: 12,
    sequence: 21,
    window: 20,
  });
});
afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("comes back to the older messages someone was reading", () => {
  const history = open(20);

  expect(history.current.anchor).toBe(20);
  expect(history.current.jumpFor(false)).toBe("message:121");
  expect(history.current.target).toMatchObject({ offset: 12 });
});

it("loads the messages around the place when its pages are gone", async () => {
  const calls = stubApi({
    [`GET messages/${CHAT}`]: messagePage([message(20), message(21)]),
  });
  const history = open(undefined);
  await settle();

  expect(calls.map(call => call.query.around)).toEqual(["21"]);
  expect(history.current.jumpFor(false)).toBe("message:121");
});
