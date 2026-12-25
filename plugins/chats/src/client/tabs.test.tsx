import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setLooking, VIEWER } from "@/tests/browser";

import type { TabBid } from "./tabs";

import { isBetterTab } from "./tabs";

const channels = new Set<FakeChannel>();
class FakeChannel extends EventTarget {
  constructor() {
    super();
    channels.add(this);
  }

  close() {
    channels.delete(this);
  }

  postMessage(data: unknown) {
    for (const other of channels) {
      if (other === this) continue;
      other.dispatchEvent(new MessageEvent("message", { data }));
    }
  }
}

/** The browser's locks, which all of its tabs share. */
const createLocks = () => {
  const held = new Set<string>();

  return {
    request: async (
      name: string,
      _options: LockOptions,
      run: (lock: null | { name: string }) => Promise<void>,
    ) => {
      if (held.has(name)) {
        await run(null);

        return;
      }
      held.add(name);
      await run({ name });
      held.delete(name);
    },
  };
};

const leaves: (() => void)[] = [];

/** Another tab of the same browser: its own copy of the code and its state. */
const openTab = async (viewerId = VIEWER) => {
  vi.resetModules();
  const tabs = await import("./tabs");
  const { bindViewer } = await import("./viewer");
  bindViewer(viewerId);
  const leave = tabs.joinTabs();
  leaves.push(leave);

  return {
    /** An event reaches this tab, which the member is or is not using. */
    hear: async (
      eventId: string,
      { isLooking = false, isViewing = false } = {},
    ) => {
      setLooking(isLooking);

      return await tabs.electTab(viewerId, eventId, isViewing);
    },
    leave,
  };
};

const settle = async <Result,>(answers: Promise<Result>[]) => {
  await vi.advanceTimersByTimeAsync(200);

  return await Promise.all(answers);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  const locks = createLocks();
  vi.spyOn(navigator, "locks", "get").mockReturnValue(
    locks as unknown as LockManager,
  );
});

afterEach(async () => {
  for (const leave of leaves.splice(0)) leave();
  // Lets go of the events held for this browser.
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bid = (change: Partial<TabBid>): TabBid => ({
  eventId: "event",
  isFocused: false,
  isViewing: false,
  isVisible: false,
  lastActiveAt: 0,
  tab: "a",
  viewerId: VIEWER,
  ...change,
});

it("prefers the tab in use, then a visible one, then the one used last", () => {
  const order = [
    bid({ isFocused: true, isVisible: true }),
    bid({ isVisible: true, lastActiveAt: 5 }),
    bid({ isVisible: true, lastActiveAt: 1 }),
    bid({ lastActiveAt: 9 }),
  ];

  for (const [index, better] of order.entries()) {
    for (const worse of order.slice(index + 1)) {
      expect(isBetterTab(better, worse)).toBe(true);
      expect(isBetterTab(worse, better)).toBe(false);
    }
  }
});

it("lets exactly the tab in use handle an event all tabs received", async () => {
  const [first, used, last] = [
    await openTab(),
    await openTab(),
    await openTab(),
  ];

  const verdicts = await settle([
    first.hear("event"),
    used.hear("event", { isLooking: true }),
    last.hear("event"),
  ]);

  expect(verdicts).toEqual([
    null,
    { isAnyVisible: true, isViewed: false },
    null,
  ]);
});

it("still picks one when no tab stands out", async () => {
  const tabs = [await openTab(), await openTab(), await openTab()];

  const verdicts = await settle(tabs.map(async tab => await tab.hear("event")));

  expect(verdicts.filter(Boolean)).toEqual([
    { isAnyVisible: false, isViewed: false },
  ]);
});

it("knows when the conversation is being read in another tab", async () => {
  const [reading, used] = [await openTab(), await openTab()];

  const verdicts = await settle([
    reading.hear("event", { isViewing: true }),
    used.hear("event", { isLooking: true }),
  ]);

  expect(verdicts).toEqual([null, { isAnyVisible: true, isViewed: true }]);
});

it("handles a repeated event once and a new one again", async () => {
  const tab = await openTab();

  const repeated = await settle([tab.hear("event"), tab.hear("event")]);
  const next = await settle([tab.hear("another")]);

  expect(repeated.filter(Boolean)).toHaveLength(1);
  expect(next[0]).not.toBeNull();
});

it("finds an event taken when it decides late", async () => {
  const [quick, slow] = [await openTab(), await openTab()];
  await settle([quick.hear("event")]);
  // A frozen tab never heard the other's answer.
  slow.leave();

  expect(await settle([slow.hear("event", { isLooking: true })])).toEqual([
    null,
  ]);
});

it("does not count a closed tab or one of another account", async () => {
  const [closed, stranger, own] = [
    await openTab(),
    await openTab(99),
    await openTab(),
  ];
  closed.leave();

  const [verdict] = await settle([
    own.hear("event"),
    stranger.hear("event", { isLooking: true, isViewing: true }),
  ]);

  expect(verdict).toEqual({ isAnyVisible: false, isViewed: false });
});
