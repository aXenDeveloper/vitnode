import type { AnalyticsUnit } from "@vitnode/api/lib/analytics/contract";

import { render } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it } from "vitest";

import { AnalyticsTableValue } from "./data-table";

const show = (unit: AnalyticsUnit, value: number, rolls?: boolean) =>
  render(
    <IntlProvider
      locale="en"
      messages={{ admin: { analytics: {} } }}
      timeZone="UTC"
    >
      <AnalyticsTableValue
        rolls={rolls}
        unit={unit}
        value={{ denominator: null, numerator: null, reason: null, value }}
      />
    </IntlProvider>,
  ).container;

const rolling = (container: HTMLElement) =>
  container.querySelector('[data-slot="sliding-number-value"]')?.textContent;

describe("a number in an analytics table", () => {
  it("rolls as a count and as a share", () => {
    expect(rolling(show("count", 14_303, true))).toBe("14,303");
    expect(rolling(show("ratio", 0.395, true))).toBe("39.5%");
  });

  it("stays text as a duration, and in a table that may be long", () => {
    const duration = show("seconds", 12_540, true);
    const long = show("count", 14_303);

    expect(rolling(duration)).toBeUndefined();
    expect(duration.textContent).toMatch(/3.+29/);
    expect(rolling(long)).toBeUndefined();
    expect(long.textContent).toBe("14,303");
  });
});
