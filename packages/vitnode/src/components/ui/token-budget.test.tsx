import { render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it, vi } from "vitest";

import { TokenBudget } from "./token-budget";

vi.unmock("use-intl");

const budget = (value: number, limit = 2_000) => (
  <IntlProvider locale="de" messages={{}} timeZone="UTC">
    <TokenBudget label="Ausgabetokens" limit={limit} value={value} />
  </IntlProvider>
);

describe("TokenBudget", () => {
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
