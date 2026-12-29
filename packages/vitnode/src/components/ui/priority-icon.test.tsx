import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { PriorityIcon } from "./priority-icon";

it.each([
  [-10, "low"],
  [0, "normal"],
  [10, "high"],
] as const)("maps priority %i to %s", (priority, level) => {
  const label = `Priorytet ${priority}`;
  const view = render(<PriorityIcon label={label} priority={priority} />);

  const icon = view.getByRole("img", { name: label });
  expect(icon.getAttribute("data-priority")).toBe(level);

  view.rerender(<PriorityIcon priority={priority} />);
  expect(view.queryByRole("img")).toBeNull();
});
