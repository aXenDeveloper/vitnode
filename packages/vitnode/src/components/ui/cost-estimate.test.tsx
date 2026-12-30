import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CostEstimate } from "./cost-estimate";

const labels = {
  cost: "Estimated cost",
  credits: "Credits",
  over: (missing: string) => `${missing} short`,
  unavailable: "Unknown",
};

describe("CostEstimate", () => {
  it("announces changes and distinguishes missing, tiny and zero costs", () => {
    const preview = (amount: null | number) => (
      <CostEstimate amount={amount} description="One call" labels={labels} />
    );
    const { rerender } = render(preview(null));
    const output = screen.getByRole("status");
    expect(output.textContent).toContain("Unknown");
    rerender(preview(0.0000003));
    expect(output.textContent).toContain("<$0.000001");
    rerender(preview(0));
    expect(output.textContent).toContain("$0.00");
    rerender(preview(0.0004));
    expect(output.textContent).toContain("$0.0004");
    expect(screen.getByText("One call")).toBeTruthy();
  });

  it("warns only when the estimate passes the credits", () => {
    const { rerender } = render(
      <CostEstimate amount={2} credits={5} labels={labels} />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<CostEstimate amount={6} credits={5} labels={labels} />);
    expect(screen.getByRole("alert").textContent).toContain("$1.00 short");
  });
});
