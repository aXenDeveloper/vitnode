import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JsonDiff } from "./json-diff";

const labels = {
  added: "is new.",
  after: "Draft",
  before: "Saved",
  changed: (before: string, after: string) =>
    `was ${before} and is ${after} now.`,
  edited: "has a new value.",
  empty: "No changes",
  missing: "Not here",
  more: (count: number) => `… ${count} more`,
  removed: "is gone.",
  retyped: (before: string, after: string) =>
    `was ${before} and is ${after} now.`,
  title: (count: number) => `${count} changes`,
};

const sentences = () =>
  screen.getAllByRole("button").map(button => button.textContent);

describe("JsonDiff", () => {
  it("ignores key order and unchanged nested values", () => {
    render(
      <JsonDiff
        after={{ nested: [true], id: 1 }}
        before={{ id: 1, nested: [true] }}
        labels={labels}
      />,
    );

    expect(
      screen
        .getByText("No changes")
        .closest('[data-slot="empty"]')
        ?.querySelector("svg"),
    ).toBeTruthy();
  });

  it("distinguishes missing keys from null and handles inherited names", () => {
    render(
      <JsonDiff
        after={{ constructor: null }}
        before={{ removed: false }}
        labels={labels}
      />,
    );

    expect(sentences()).toEqual(["removed is gone.", "constructor is new."]);
  });

  it("escapes literal dots, compares by index and omits unchanged siblings", () => {
    render(
      <JsonDiff
        after={{ "a.b": ["same", "2"] }}
        before={{ "a.b": ["same", 2] }}
        labels={labels}
      />,
    );

    expect(sentences()).toEqual(['["a.b"][1] was number and is string now.']);
  });
});
