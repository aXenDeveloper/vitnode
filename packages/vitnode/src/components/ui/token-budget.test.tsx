import { render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it, vi } from "vitest";

import { TokenBudget, TokenMeter } from "./token-budget";

vi.unmock("use-intl");

const budget = (value: number, limit = 2_000) => (
  <IntlProvider locale="de" messages={{}} timeZone="UTC">
    <TokenMeter label="Ausgabetokens" limit={limit} value={value} />
  </IntlProvider>
);

describe("TokenMeter", () => {
  it("keeps the localized count visible beyond the meter's upper bound", () => {
    const { rerender } = render(budget(0));
    const meter = screen.getByRole("meter", { name: "Ausgabetokens" });
    expect(meter.getAttribute("aria-valuenow")).toBe("0");
    rerender(budget(1_250));
    expect(meter.getAttribute("aria-valuenow")).toBe("1250");
    expect(meter.getAttribute("aria-valuemax")).toBe("2000");
    rerender(budget(2_500));
    expect(meter.getAttribute("aria-valuenow")).toBe("2000");
    expect(meter.getAttribute("aria-valuetext")).toBe("2.500 / 2.000");
  });

  it("omits a meter with no usable limit or count", () => {
    const { rerender } = render(budget(10, 0));
    expect(screen.queryByRole("meter")).toBeNull();
    rerender(budget(Number.NaN));
    expect(screen.queryByRole("meter")).toBeNull();
  });
});

describe("TokenBudget", () => {
  it("counts items past the alert and past their limit", () => {
    const view = (alertAt: number) => (
      <IntlProvider locale="en" messages={{}} timeZone="UTC">
        <TokenBudget
          alertAt={alertAt}
          budget={100}
          items={[
            { id: "a", limit: 40, name: "Support", value: 35 },
            { id: "b", limit: 10, name: "Billing", value: 12 },
            { id: "c", limit: 50, name: "Docs", value: 30 },
          ]}
          labels={{
            alert: "Alert at",
            budget: total => `of ${total}`,
            over: "Over",
            status: counts => `${counts.past} past, ${counts.over} over`,
            total: "Tokens used",
            used: percent => <>{percent} used</>,
          }}
          onAlertAtChange={vi.fn()}
        />
      </IntlProvider>
    );
    const { rerender } = render(view(0.8));
    expect(screen.getByRole("status").textContent).toBe("2 past, 1 over");
    expect(
      screen
        .getByRole("meter", { name: "Tokens used" })
        .getAttribute("aria-valuetext"),
    ).toBe("77 / 100, 77%");
    rerender(view(0.6));
    expect(screen.getByRole("status").textContent).toBe("3 past, 1 over");
  });
});
