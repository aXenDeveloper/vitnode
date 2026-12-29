import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Poll } from "./poll";

const props = {
  "aria-label": "How do you brew?",
  labels: {
    votes: (count: number) => (count === 1 ? "vote" : "votes"),
    yourChoice: "Your choice",
  },
  options: [
    { id: 11, label: "Espresso" },
    { id: 22, label: "Pour over" },
    { id: 33, label: "French press" },
  ],
};

describe("Poll", () => {
  it("replaces a single choice with its numeric ID", () => {
    const change = vi.fn();
    render(<Poll {...props} onValueChange={change} value={[11]} />);
    const second = screen.getAllByRole("radio")[1];
    if (!second) throw new Error("Missing second radio");
    fireEvent.click(second);
    expect(change).toHaveBeenLastCalledWith([22]);
  });

  it("lets a voter deselect at the limit while blocking new choices", () => {
    const change = vi.fn();
    render(
      <Poll
        {...props}
        maxChoices={2}
        onValueChange={change}
        value={[11, 22]}
      />,
    );
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[2]?.hasAttribute("data-disabled")).toBe(true);
    if (!boxes[0]) throw new Error("Missing first checkbox");
    fireEvent.click(boxes[0]);
    expect(change).toHaveBeenLastCalledWith([22]);
  });

  it("uses voters as the denominator and removes totals when access changes", () => {
    const results = {
      options: [
        { id: 22, votes: 2 },
        { id: 11, votes: 3 },
      ],
      voters: 4,
    };
    const { container, rerender } = render(
      <Poll {...props} maxChoices={2} results={results} value={[11]} />,
    );
    expect(screen.getByText("75%")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("0%")).toBeTruthy();

    rerender(<Poll {...props} maxChoices={2} results={null} value={[11]} />);
    expect(screen.getByText("Your choice")).toBeTruthy();
    expect(container.textContent).not.toMatch(/%|votes/);
    expect(container.querySelector("[data-slot=poll-track]")).toBeNull();
    expect(container.querySelector("[data-slot=sliding-number]")).toBeNull();
  });
});
