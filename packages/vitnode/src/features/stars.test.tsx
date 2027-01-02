import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { StarsInput } from "./stars";

it("is a group of radio buttons that gives the chosen number", () => {
  const onChange = vi.fn();
  render(<StarsInput label="Rate" onChange={onChange} value={2} />);

  expect(screen.getByRole("group", { name: "Rate" })).toBeDefined();
  const stars = screen.getAllByRole<HTMLInputElement>("radio");
  expect(stars.map(({ checked }) => checked)).toEqual([
    false,
    true,
    false,
    false,
    false,
  ]);
  fireEvent.click(stars[3]);
  expect(onChange).toHaveBeenCalledWith(4);
});
