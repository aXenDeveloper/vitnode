import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, onTestFinished, vi } from "vitest";

import { TimeZonePicker } from "./time-zone-picker";

it("filters by a seasonal offset and emits the IANA identifier", async () => {
  // The DOM test environment lacks the Web Animations API used by Base UI.
  const prototype = Element.prototype;
  const previous = Object.getOwnPropertyDescriptor(prototype, "getAnimations");
  if (!previous)
    Object.defineProperty(prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  onTestFinished(() => {
    if (!previous) Reflect.deleteProperty(prototype, "getAnimations");
  });
  const change = vi.fn();
  render(
    <TimeZonePicker
      aria-label="Zone"
      at={new Date("2026-07-15T12:00:00Z")}
      autoLabel="Automatic"
      onChange={change}
      value="auto"
      zones={["UTC", "America/New_York", "Asia/Kolkata"]}
    />,
  );
  const input = screen.getByRole<HTMLInputElement>("combobox", {
    name: "Zone",
  });
  expect(input.value).toBe("Automatic");
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(await screen.findByText("UTC+05:30")).toBeDefined();
  fireEvent.change(input, { target: { value: "-04:00" } });
  const result = await screen.findByRole("option", { name: /New York/ });
  expect(screen.queryByRole("option", { name: /Kolkata/ })).toBeNull();
  fireEvent.click(result);
  expect(change).toHaveBeenCalledWith("America/New_York");
});
