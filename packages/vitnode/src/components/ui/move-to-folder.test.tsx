import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import { MoveToFolder } from "./move-to-folder";

describe("MoveToFolder", () => {
  it("blocks the current folder and filters duplicate names by their parent without submitting", () => {
    const change = vi.fn();
    const props = {
      currentId: "a",
      folders: [
        { id: "a", name: "Notes", path: ["Design"] },
        { id: "b", name: "Notes", path: ["Engineering"] },
      ],
      labels: {
        current: "Current",
        empty: "No matches",
        legend: "Destination",
        search: "Search folders",
      },
      onValueChange: change,
    };
    const { rerender } = render(<MoveToFolder {...props} />);
    const current = screen.getByRole("treeitem", { name: /Current/ });
    expect(current.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(current);
    expect(change).not.toHaveBeenCalled();
    const search = screen.getByRole("searchbox", { name: "Search folders" });
    fireEvent.change(search, { target: { value: "unknown" } });
    expect(screen.getByRole("status").textContent).toBe("No matches");
    expect(
      screen.getByRole("status").querySelector('[data-illustration="search"]'),
    ).toBeTruthy();
    fireEvent.change(search, { target: { value: " ENGINE " } });
    expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("treeitem"));
    expect(change).toHaveBeenCalledWith("b");
    rerender(<MoveToFolder {...props} value="b" />);
    expect(
      screen.getByRole("treeitem", { selected: true }).textContent,
    ).toContain("Engineering");
  });
});
