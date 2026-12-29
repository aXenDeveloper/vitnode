import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CostEstimate } from "./cost-estimate";

describe("CostEstimate", () => {
  it("announces changes and distinguishes missing, tiny and zero costs", () => {
    const preview = (amount: null | number) => (
      <CostEstimate
        amount={amount}
        description="One call"
        label="Estimated cost"
        locale="en-US"
        unavailable="Unknown"
      />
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
    expect(output.textContent).toContain("One call");
  });
});
