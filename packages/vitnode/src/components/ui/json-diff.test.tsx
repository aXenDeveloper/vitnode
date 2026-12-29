import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JsonDiff } from "./json-diff";

const labels = { after: "Draft", before: "Saved", empty: "No changes" };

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

    expect(
      screen.getByText("$.constructor").nextElementSibling?.textContent,
    ).toBe("+Draftnull");
    expect(screen.getByText("$.removed").nextElementSibling?.textContent).toBe(
      "−Savedfalse",
    );
  });

  it("escapes literal dots, compares by index and omits unchanged siblings", () => {
    render(
      <JsonDiff
        after={{ "a.b": ["same", "2"] }}
        before={{ "a.b": ["same", 2] }}
        labels={labels}
      />,
    );

    expect(screen.getByText('$["a.b"][1]')).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText('"2"')).toBeTruthy();
    expect(screen.queryByText('"same"')).toBeNull();
  });
});
