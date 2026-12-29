import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createFeedNavigation } from "./feed-navigation";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (paint: FrameRequestCallback) =>
    setTimeout(() => paint(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([0, 60])(
  "keeps the last sort chosen %i ms after opening the range",
  elapsed => {
    const navigation = createFeedNavigation();
    const visits: string[] = [];
    navigation.schedule(() => visits.push("top"), 200);
    vi.advanceTimersByTime(elapsed);
    navigation.schedule(() => visits.push("views"), 0);
    vi.runAllTimers();
    expect(visits).toEqual(["views"]);
  },
);

it("never opens a stale feed after leaving the page", () => {
  const navigation = createFeedNavigation();
  const visit = vi.fn();
  navigation.schedule(visit, 150);
  vi.advanceTimersByTime(40);
  navigation.cancel();
  vi.runAllTimers();
  expect(visit).not.toHaveBeenCalled();
});
