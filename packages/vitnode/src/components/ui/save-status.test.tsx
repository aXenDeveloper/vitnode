import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SaveStatus } from "./save-status";

describe("SaveStatus", () => {
  it("announces updates in one persistent region and keeps the spinner decorative", () => {
    const { rerender } = render(
      <SaveStatus state="saving">Saving…</SaveStatus>,
    );
    const region = screen.getByRole("status");

    expect(region.textContent).toBe("Saving…");
    expect(region.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    rerender(<SaveStatus state="failed">Couldn’t save. Try again.</SaveStatus>);

    expect(screen.getByRole("status")).toBe(region);
    expect(region.textContent).toBe("Couldn’t save. Try again.");
  });

  it("provides a keyboard focus target only when there is a hint", () => {
    const { rerender } = render(
      <SaveStatus hint="Only editors can see this draft." state="draft">
        Draft saved
      </SaveStatus>,
    );

    expect(screen.getByText("Draft saved").getAttribute("tabindex")).toBe("0");

    rerender(<SaveStatus state="saved">Saved</SaveStatus>);

    expect(screen.getByText("Saved").hasAttribute("tabindex")).toBe(false);
  });
});
