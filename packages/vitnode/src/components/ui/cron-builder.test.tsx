import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it, vi } from "vitest";

import { CronBuilder } from "./cron-builder";

const renderBuilder = (props: React.ComponentProps<typeof CronBuilder>) =>
  render(
    <IntlProvider locale="en" messages={{}} timeZone="UTC">
      <CronBuilder {...props} />
    </IntlProvider>,
  );
const namespace = "admin.advanced.cron.builder";
const field = (name: string) =>
  screen.getByRole("textbox", { name: `${namespace}.${name}` });
const type = (name: string, value: string) =>
  fireEvent.change(field(name), { target: { value } });

describe("CronBuilder", () => {
  it("reports each edit and holds it back while a field is wrong", () => {
    const onValueChange = vi.fn();
    renderBuilder({ defaultValue: "0 3 * * *", onValueChange: onValueChange });
    expect(onValueChange).not.toHaveBeenCalled();

    type("hour", "8-16/2");
    expect(onValueChange).toHaveBeenLastCalledWith("0 8-16/2 * * *");
    type("hour", "24");
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(field("hour").getAttribute("aria-invalid")).toBe("true");

    fireEvent.click(
      screen.getByRole("button", { name: `${namespace}.presets.weekdays` }),
    );
    expect(onValueChange).toHaveBeenLastCalledWith("0 9 * * 1-5");
    expect(field("weekday").getAttribute("value")).toBe("1-5");
  });

  it("fills every field from one pasted expression", () => {
    const onValueChange = vi.fn();
    renderBuilder({ onValueChange: onValueChange });
    fireEvent.paste(field("minute"), {
      clipboardData: { getData: () => " 15 6  1 */3 * " },
    });
    expect(onValueChange).toHaveBeenLastCalledWith("15 6 1 */3 *");
  });

  it("says when a schedule skips months and when it never runs", () => {
    const onValueChange = vi.fn();
    renderBuilder({ defaultValue: "0 3 31 * *", onValueChange: onValueChange });
    expect(screen.getByText(`${namespace}.short_month`)).toBeTruthy();
    type("month", "2");
    expect(screen.getByText(`${namespace}.never`)).toBeTruthy();
    expect(onValueChange).toHaveBeenLastCalledWith(null);
  });
});
