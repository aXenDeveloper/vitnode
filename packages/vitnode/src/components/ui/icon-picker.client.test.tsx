import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { loadPhosphorIconCatalog } from "./icon-catalog";
import { IconPicker } from "./icon-picker";

test("searches and renders Duotone icons while emitting the saved menu ID", async () => {
  const onSelect = vi.fn();
  await act(async () => {
    render(
      <IconPicker icons={["home", "bell"]} onSelect={onSelect} value="home" />,
    );
    await loadPhosphorIconCatalog();
  });
  await act(async () => vi.dynamicImportSettled());

  const home = screen.getByRole("button", { name: "Home" });
  expect(home.getAttribute("aria-pressed")).toBe("true");
  expect(
    home.querySelector('svg.phosphor-house path[opacity="0.2"]'),
  ).not.toBeNull();

  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "house" },
  });
  expect(screen.queryByRole("button", { name: "Bell" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  expect(onSelect).toHaveBeenCalledWith("home", "duotone");
});
