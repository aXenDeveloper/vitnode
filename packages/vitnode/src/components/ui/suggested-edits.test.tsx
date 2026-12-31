import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  diffSuggestedEdits,
  SuggestedEdits,
  SuggestedEditsBar,
  type SuggestedEditsLabels,
  SuggestedEditsText,
  suggestedEditsText,
} from "./suggested-edits";

const labels: SuggestedEditsLabels = {
  accept: "Accept",
  acceptAll: "Accept all",
  edit: ({ insert, remove }, { decision, position, total }) =>
    `${position}/${total} ${decision ?? "pending"}: ${remove} to ${insert}`,
  keys: "Enter accepts",
  pending: count => `${count} edits`,
  position: (position, total) => `Edit ${position} of ${total}`,
  reject: "Reject",
  rejectAll: "Reject all",
  reviewed: "All reviewed",
  totals: (accepted, rejected) => `${accepted} accepted, ${rejected} rejected`,
  undo: "Undo",
};

describe("SuggestedEdits", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // The test DOM has no animations to measure, so it runs the still path.
    vi.stubGlobal("matchMedia", () => ({
      addEventListener: vi.fn(),
      matches: true,
      removeEventListener: vi.fn(),
    }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reviews each edit from the keyboard, moves on and undoes the last step", () => {
    const onDecisionsChange = vi.fn();
    render(
      <SuggestedEdits
        content={[
          "We ",
          { id: "a", insert: "were", remove: "was" },
          " ready ",
          { id: "b", insert: "early", remove: "prior" },
        ]}
        labels={labels}
        onDecisionsChange={onDecisionsChange}
      >
        <SuggestedEditsText />
        <SuggestedEditsBar />
      </SuggestedEdits>,
    );
    const first = screen.getByRole("button", { name: /^1\/2/ });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "Enter" });
    expect(onDecisionsChange).toHaveBeenLastCalledWith(
      { a: "accepted" },
      "We were ready prior",
    );
    const second = screen.getByRole("button", { name: /^2\/2 pending/ });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: "Backspace" });
    act(() => vi.runAllTimers());
    expect(screen.getByRole("status").textContent).toContain(
      "1 accepted, 1 rejected",
    );
    expect(document.activeElement?.getAttribute("role")).toBe("group");
    expect(first.textContent).toBe("were");

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    act(() => vi.runAllTimers());
    expect(screen.getByRole("status").textContent).toBe("1 edits");
    expect(second.querySelector("del")?.textContent).toBe("prior");
  });

  it("renders a new passage as literal text when starting at the caret", () => {
    const passage = "<img src=x>\nZażółć gęślą jaźń";
    const { container } = render(
      <SuggestedEdits content={diffSuggestedEdits("", passage)}>
        <SuggestedEditsText />
      </SuggestedEdits>,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("del")).toBeNull();
    expect(container.querySelector("ins")?.textContent).toBe(passage);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("compares two versions without losing a character of either", () => {
    const original = "We was ready.\n\nPlease utilize the  main door";
    const result = "We were ready.\n\nUse the  main door, thanks";
    const content = diffSuggestedEdits(original, result);
    const ids = content.flatMap(part =>
      typeof part === "string" ? [] : [part.id],
    );

    expect(content[1]).toMatchObject({ insert: "were", remove: "was" });
    expect(suggestedEditsText(content, {})).toBe(original);
    expect(
      suggestedEditsText(
        content,
        Object.fromEntries(ids.map(id => [id, "accepted" as const])),
      ),
    ).toBe(result);
  });
});
