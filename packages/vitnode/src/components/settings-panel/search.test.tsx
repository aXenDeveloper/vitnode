import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SettingsSearchInput } from "./search";

it("uses the first Escape to clear a filter, leaving the next Escape to the panel", () => {
  const change = vi.fn();
  const field = (value: string) => (
    <SettingsSearchInput label="Search" value={value} onValueChange={change} />
  );
  const { rerender } = render(field("email"));
  const input = screen.getByRole("searchbox");
  expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(false);
  expect(change).toHaveBeenCalledWith("");
  rerender(field(""));
  expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(true);
  expect(change).toHaveBeenCalledOnce();
});
