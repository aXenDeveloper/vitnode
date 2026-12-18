import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ReactionFlight } from "./reaction-flight";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = () => {
  vi.useFakeTimers({
    toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  const motion = { matches: false };
  vi.stubGlobal("matchMedia", () => motion);
  const onLand = vi.fn();
  const { unmount } = render(
    <ReactionFlight
      flight={{ code: "like", from: new DOMRect(0, 0, 16, 16), id: 1 }}
      list={{ current: document.body }}
      onLand={onLand}
      reaction={{ icon: null, image: null, kind: "emoji" }}
    />,
  );
  return { motion, onLand, unmount };
};

it("waits for a late pill and lands once if the pill disappears during flight", () => {
  const { onLand } = start();
  vi.advanceTimersByTime(600);
  const pill = document.createElement("span");
  pill.dataset.reactionIcon = "like";
  document.body.append(pill);
  vi.advanceTimersByTime(300);
  expect(onLand).not.toHaveBeenCalled();
  pill.remove();
  vi.advanceTimersToNextFrame();
  expect(onLand).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("ends a pending flight when the target never appears", () => {
  const { onLand } = start();
  vi.advanceTimersByTime(1000);
  expect(onLand).toHaveBeenCalledOnce();
});

it("honors a switch to reduced motion while waiting", () => {
  const { onLand, motion } = start();
  motion.matches = true;
  vi.advanceTimersToNextFrame();
  expect(onLand).toHaveBeenCalledOnce();
});

it("cancels the frame when unmounted", () => {
  const { onLand, unmount } = start();
  unmount();
  vi.advanceTimersByTime(1000);
  expect(onLand).not.toHaveBeenCalled();
});
