import { act } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { FollowToggle } from "@/tanstack/follow/follow-toggle";

import { Progress } from "./progress";
import { ValueSwap } from "./value-swap";

it("hydrates controls before applying the browser's reduced motion preference", async () => {
  const view = (
    <div>
      <ValueSwap swapKey="all">All topics</ValueSwap>
      <Progress aria-label="Upload" value={null} />
      <FollowToggle
        beat="idle"
        disabled={false}
        following={false}
        onToggle={vi.fn()}
        pending={null}
        variant="outline"
      />
    </div>
  );
  const container = document.createElement("div");
  container.innerHTML = renderToString(view);
  const original = container.firstElementChild;
  const onRecoverableError = vi.fn();
  const media = {
    addEventListener: vi.fn(),
    matches: true,
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("matchMedia", () => media);
  let root: Root | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(container, view, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.firstElementChild).toBe(original);
    expect(container.textContent).toContain("All topics");
    expect(container.querySelector("[data-slot=value-swap]")).toBeNull();
    expect(container.querySelector("button")?.disabled).toBe(false);
  } finally {
    act(() => root?.unmount());
    vi.unstubAllGlobals();
  }
});
