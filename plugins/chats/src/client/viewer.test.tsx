import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { shareInChat, useSharedPage } from "@/share/share-store";
import {
  body,
  CHAT,
  PEER,
  stubApi,
  stubUploads,
  VIEWER,
} from "@/tests/browser";
import { startCooldown, useCooldown } from "@/ui/composer/cooldown";
import { addFiles, usePendingFiles } from "@/ui/composer/uploads";
import { setPanelOpen, wasPanelOpen } from "@/ui/global/open-state";
import { setInboxView, useInboxView } from "@/ui/inbox/inbox-view";
import { outboxKey, sendOutgoing, useOutgoing } from "@/ui/thread/outbox";

import { setCreateGroupOpen, useIsCreateGroupOpen } from "./compose-store";
import { openConversation, openMember, useDock } from "./dock-store";
import {
  readScrollAnchor,
  useDraft,
  writeDraft,
  writeScrollAnchor,
} from "./drafts";
import {
  noteReceipt,
  noteRevoked,
  noteTyping,
  useIsRevoked,
  useReceipts,
  useTyping,
} from "./live-store";
import { usePanelState } from "./panel-store";
import { bindViewer, useIsBound } from "./viewer";

const NEXT = 7;
const SHARING = [{ deliveredSequence: 0, readSequence: 0, userId: PEER }];

beforeEach(() => {
  vi.useFakeTimers();
  stubApi({});
  stubUploads();
  window.sessionStorage.clear();
  bindViewer(VIEWER);
});

afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** What a member leaves behind in a tab: how it gets there and where it shows. */
const LEFT_BEHIND: Record<
  string,
  { leave: () => void; useLeft: () => unknown }
> = {
  "a file being attached": {
    leave: () => addFiles(CHAT, [new File(["x"], "salary.pdf")]),
    useLeft: () => usePendingFiles(CHAT).length,
  },
  "a page being shared": {
    leave: () => shareInChat({ title: "Page", url: "/page" }),
    useLeft: useSharedPage,
  },
  "a wait for the next message": {
    leave: () => startCooldown(CHAT, Date.now() + 60_000),
    useLeft: () => useCooldown(CHAT),
  },
  "an unsent message": {
    leave: () =>
      sendOutgoing(
        outboxKey(NEXT, CHAT),
        {
          files: [],
          input: { body: body("secret"), clientId: "client-1" },
          replyTo: null,
        },
        async () => await new Promise(() => undefined),
      ),
    useLeft: () => useOutgoing(outboxKey(NEXT, CHAT)).length,
  },
  "how far others have read": {
    leave: () =>
      noteReceipt(CHAT, {
        deliveredSequence: 5,
        readSequence: 5,
        userId: PEER,
      }),
    useLeft: () => useReceipts(CHAT, SHARING)[0].readSequence,
  },
  "the global chat's panel": {
    leave: () => setPanelOpen(VIEWER, true),
    useLeft: () => [usePanelState().isOpen, wasPanelOpen(VIEWER)],
  },
  "the inbox search": {
    leave: () => setInboxView({ search: "dana" }),
    useLeft: () => useInboxView().search,
  },
  "the new group dialog": {
    leave: () => setCreateGroupOpen(true),
    useLeft: useIsCreateGroupOpen,
  },
  "the place in a history": {
    leave: () =>
      writeScrollAnchor(CHAT, {
        messageId: 3,
        offset: 8,
        sequence: 3,
        window: null,
      }),
    useLeft: () => readScrollAnchor(CHAT),
  },
  "a lost conversation": {
    leave: () => noteRevoked(CHAT),
    useLeft: () => useIsRevoked(CHAT),
  },
  "a draft to a member": {
    leave: () => writeDraft({ memberId: PEER }, { body: body("secret") }),
    useLeft: () => useDraft({ memberId: PEER }),
  },
  "a draft in a conversation": {
    leave: () => writeDraft({ conversationId: CHAT }, { body: body("secret") }),
    useLeft: () => useDraft({ conversationId: CHAT }),
  },
  "open windows": {
    leave: () => {
      openConversation(CHAT);
      openMember(PEER);
    },
    useLeft: () => useDock().windows.length,
  },
  "who is typing": {
    leave: () =>
      noteTyping({ conversationId: CHAT, isTyping: true, userId: PEER }),
    useLeft: () => useTyping(CHAT).length,
  },
};

it.each(
  Object.entries(LEFT_BEHIND).flatMap(([what, { leave, useLeft }]) => [
    { leave, next: NEXT, useLeft, what, who: "the next account" },
    { leave, next: null, useLeft, what, who: "a guest" },
  ]),
)("never shows $what to $who", ({ leave, next, useLeft }) => {
  const clean = renderHook(useLeft).result.current;
  leave();
  expect(renderHook(useLeft).result.current).not.toEqual(clean);

  bindViewer(next);

  // Without waiting for anything: the very next thing drawn is already clean.
  expect(renderHook(useLeft).result.current).toEqual(clean);
});

it("draws nothing for a member before the stores are theirs", () => {
  const { result } = renderHook(() => [useIsBound(VIEWER), useIsBound(NEXT)]);
  expect(result.current).toEqual([true, false]);

  bindViewer(NEXT);

  expect(renderHook(() => useIsBound(NEXT)).result.current).toBe(true);
  expect(renderHook(() => useIsBound(VIEWER)).result.current).toBe(false);
});

it("keeps what was written while the same member stays signed in", () => {
  writeDraft({ conversationId: CHAT }, { body: body("mine") });

  bindViewer(VIEWER);

  expect(
    renderHook(() => useDraft({ conversationId: CHAT })).result.current,
  ).toEqual({ body: body("mine") });
});
