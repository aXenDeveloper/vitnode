import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readDraft, writeDraft } from "./client/drafts";
import { bindViewer, boundViewer } from "./client/viewer";
import { messagesNavItem } from "./navigation";
import {
  type ApiCall,
  createBrowser,
  profile,
  refusal,
  settle,
  stubApi,
  VIEWER,
} from "./tests/browser";

const PROFILE = "GET account/profile";
const BADGE = "GET inbox/badge";
const badge = {
  global: { isEnabled: true, mentions: 2, unread: 40 },
  mutedUnread: 7,
  requests: 1,
  unread: 3,
};
let calls: ApiCall[];

const open = async (viewerId: null | number) => {
  const browser = createBrowser(viewerId);
  const useStatus = messagesNavItem.action?.useStatus;
  if (!useStatus) throw new Error("The item has no status.");
  const { result } = renderHook(() => useStatus(), {
    wrapper: browser.wrapper,
  });
  await settle();

  return { ...browser, status: result };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  calls = stubApi({ [BADGE]: badge, [PROFILE]: profile() });
});

afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("counts the member's unread conversations, without muted or global ones", async () => {
  const { status } = await open(VIEWER);

  expect(status.current).toEqual({ count: 3 });
});

it("is hidden for a guest, who asks the server nothing", async () => {
  const { status } = await open(null);

  expect(status.current).toBeNull();
  expect(calls).toEqual([]);
});

it.each([
  [
    "their role may not use chats",
    { [BADGE]: badge, [PROFILE]: profile({ limits: { canUse: false } }) },
  ],
  [
    "the server refuses",
    {
      [BADGE]: () => refusal(404, { code: "not_allowed" }),
      [PROFILE]: profile(),
    },
  ],
])("is hidden for a member when %s", async (_why, answers) => {
  stubApi(answers);

  const { status } = await open(VIEWER);

  expect(status.current).toBeNull();
});

it("clears what a member left behind as soon as they sign out", async () => {
  const { signIn, status } = await open(VIEWER);
  expect(boundViewer()).toBe(VIEWER);
  writeDraft(
    { conversationId: 10 },
    { body: null, replyTo: { id: 3, senderId: 1, sequence: 1 } },
  );

  act(() => signIn(null));
  await settle();

  expect(status.current).toBeNull();
  expect(readDraft({ conversationId: 10 })).toBeNull();
});
