import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SuggestedEdits } from "./suggested-edits";

const labels = {
  label: "Compare versions",
  originalLabel: "Original",
  resultLabel: "Rewritten",
};

describe("SuggestedEdits", () => {
  it("requests a version change and waits for the editor to confirm it", () => {
    const onValueChange = vi.fn();
    const props = {
      ...labels,
      onValueChange,
      original: "We was ready.",
      result: "We were ready.",
    };
    const { rerender } = render(<SuggestedEdits {...props} value="result" />);
    const original = screen.getByRole("button", { name: "Original" });
    const result = screen.getByRole("button", { name: "Rewritten" });

    expect(original.querySelector("del")?.textContent).toBe("was");
    expect(result.querySelector("ins")?.textContent).toBe("were");
    fireEvent.click(result);
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.click(original);
    expect(onValueChange).toHaveBeenCalledWith("original");
    expect(result.getAttribute("aria-pressed")).toBe("true");
    rerender(<SuggestedEdits {...props} value="original" />);
    expect(original.getAttribute("aria-pressed")).toBe("true");
    expect(result.getAttribute("aria-pressed")).toBe("false");
  });

  it("renders a new passage as literal text when starting at the caret", () => {
    const passage = "<img src=x>\nZażółć gęślą jaźń";
    render(
      <SuggestedEdits
        {...labels}
        onValueChange={vi.fn()}
        original=""
        result={passage}
        value="result"
      />,
    );

    const group = screen.getByRole("group", { name: labels.label });
    expect(group.querySelector("img")).toBeNull();
    expect(group.querySelector("del")).toBeNull();
    expect(group.querySelector("ins")?.textContent).toBe(passage);
  });
});
