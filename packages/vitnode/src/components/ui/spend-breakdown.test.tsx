import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SpendBreakdown } from "./spend-breakdown";

const props = {
  caption: "October",
  emptyLabel: "No costs",
  formatter: new Intl.NumberFormat("de-DE", {
    currency: "EUR",
    style: "currency",
  }),
  title: "Known spend",
};

describe("SpendBreakdown", () => {
  it("ranks costs and lets the reader inspect a part and restore the localized total", () => {
    render(
      <SpendBreakdown
        {...props}
        items={[
          { label: "Search", value: 1 },
          { label: "Editing", value: 3 },
        ]}
      />,
    );

    const row = screen.getByRole("button", { name: /Editing/ });
    expect(screen.getAllByRole("button")[0]).toBe(row);
    expect(row.textContent).toContain("75");
    expect(screen.getByRole("strong").textContent).toBe(
      props.formatter.format(4),
    );

    fireEvent.click(row);
    expect(row.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("strong").textContent).toBe(
      props.formatter.format(3),
    );

    fireEvent.click(row);
    expect(screen.getByRole("strong").textContent).toBe(
      props.formatter.format(4),
    );
  });

  it("distinguishes unrecorded spend from a measured zero", () => {
    const { rerender } = render(
      <SpendBreakdown
        {...props}
        items={[{ label: "Invalid", value: Number.NaN }]}
      />,
    );
    expect(
      screen
        .getByText("No costs")
        .closest('[data-slot="empty"]')
        ?.querySelector("svg"),
    ).toBeTruthy();

    rerender(
      <SpendBreakdown {...props} items={[{ label: "Free", value: 0 }]} />,
    );
    expect(screen.getByRole("strong").textContent).toBe(
      props.formatter.format(0),
    );
    expect(screen.getByRole("button").textContent).toContain("—");
  });
});
