import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { InputGroup, InputGroupAddon } from "./input-group-layout";

it("preserves addon link focus and focuses the input from plain text", () => {
  render(
    <InputGroup>
      <input aria-label="Address" data-slot="input-group-control" />
      <InputGroupAddon>
        <a href="#help">
          <span>Help</span>
        </a>
        <span>https://</span>
      </InputGroupAddon>
    </InputGroup>,
  );

  const link = screen.getByRole("link");
  link.focus();
  fireEvent.click(screen.getByText("Help"));
  expect(document.activeElement).toBe(link);

  fireEvent.click(screen.getByText("https://"));
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
});
