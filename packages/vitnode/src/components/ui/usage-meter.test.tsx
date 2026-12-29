import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { UsageMeter } from "./usage-meter";

it("keeps the numeric reading in range and announces the translated amount", () => {
  render(
    <UsageMeter
      description="Resets tomorrow"
      label="Storage"
      limit={10}
      summary="100%"
      value={12}
      valueText="12 of 10 GB"
    />,
  );
  const meter = screen.getByRole("meter", { name: "Storage" });
  expect(meter.getAttribute("aria-valuenow")).toBe("10");
  expect(meter.getAttribute("aria-valuetext")).toBe("12 of 10 GB");
  expect(meter.getAttribute("aria-describedby")).toBe(
    screen.getByText("Resets tomorrow").id,
  );
  expect(screen.getByText("100%")).toBeTruthy();
});

it.each([null, 0, Number.NaN])(
  "omits a meaningless scale for limit %s",
  limit => {
    render(
      <UsageMeter
        label="Storage"
        limit={limit}
        value={0}
        valueText={limit === null ? "Unlimited" : "Disabled"}
      />,
    );
    expect(screen.queryByRole("meter")).toBeNull();
    expect(
      screen.getByText(limit === null ? "Unlimited" : "Disabled"),
    ).toBeTruthy();
  },
);
