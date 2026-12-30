import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SaveStatus } from "./save-status";

const labels = {
  failed: "Not saved",
  saved: "Saved",
  saving: "Saving…",
};

describe("SaveStatus", () => {
  it("announces results in one persistent region and stays quiet while saving", () => {
    const { rerender } = render(<SaveStatus labels={labels} state="saving" />);
    const region = screen.getByRole("status");

    expect(region.textContent).toBe("");

    rerender(<SaveStatus labels={labels} state="saved" />);
    expect(region.textContent).toBe("Saved");

    rerender(<SaveStatus labels={labels} state="saving" />);
    expect(region.textContent).toBe("Saved");

    rerender(<SaveStatus labels={labels} state="failed" />);
    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("Not saved");
  });

  it("is a button only when there are details to open", () => {
    const { rerender } = render(
      <SaveStatus hint="Not published yet." labels={labels} state="saved" />,
    );

    expect(screen.getByRole("button", { name: "Saved" })).toBeTruthy();

    rerender(<SaveStatus labels={labels} state="saved" />);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers a retry only after a failed save", () => {
    const props = { labels, onRetry: vi.fn() };
    const { rerender } = render(<SaveStatus {...props} state="saved" />);

    expect(screen.queryByRole("button")).toBeNull();

    rerender(<SaveStatus {...props} state="failed" />);
    screen
      .getByRole("button", { name: "core.global.errors.try_again" })
      .click();

    expect(props.onRetry).toHaveBeenCalledOnce();
  });
});
