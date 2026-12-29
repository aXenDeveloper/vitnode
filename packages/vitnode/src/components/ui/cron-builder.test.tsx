import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CronBuilder } from "./cron-builder";

const namespace = "admin.advanced.cron.builder";
const choose = (field: string, value: string) => {
  fireEvent.change(
    screen.getByRole("combobox", { name: `${namespace}.${field}` }),
    {
      target: { value },
    },
  );
};

describe("CronBuilder", () => {
  it("only uses active fields and keeps the time when switching recurrence", () => {
    const onValueChange = vi.fn();
    render(<CronBuilder onValueChange={onValueChange} />);
    const preview = screen.getByRole("status", {
      name: `${namespace}.expression`,
    });
    expect(preview.textContent).toBe("0 3 * * *");
    expect(onValueChange).not.toHaveBeenCalled();

    choose("hour", "23");
    choose("minute", "59");
    choose("frequency", "weekly");
    choose("weekday", "0");
    expect(preview.textContent).toBe("59 23 * * 0");

    choose("frequency", "hourly");
    expect(preview.textContent).toBe("59 * * * *");
    choose("frequency", "interval");
    expect(preview.textContent).toBe("*/15 * * * *");
    choose("interval", "1");
    expect(preview.textContent).toBe("* * * * *");

    choose("frequency", "weekdays");
    expect(onValueChange).toHaveBeenLastCalledWith("59 23 * * 1-5");
    expect(preview.textContent).toBe("59 23 * * 1-5");
  });

  it("explains when a monthly run may skip a month", () => {
    render(<CronBuilder defaultFrequency="monthly" />);
    choose("day", "31");
    expect(screen.getByText("0 3 31 * *")).toBeTruthy();
    expect(screen.getByText(`${namespace}.short_month`)).toBeTruthy();
    choose("day", "28");
    expect(screen.queryByText(`${namespace}.short_month`)).toBeNull();
  });
});
