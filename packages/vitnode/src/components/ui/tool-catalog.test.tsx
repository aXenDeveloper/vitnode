import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { ToolCatalog } from "./tool-catalog";

const labels = {
  empty: "No tools",
  noInputs: "No inputs",
  noMatches: "No matches",
  required: "Required",
  search: "Search tools",
};

it("distinguishes an empty catalog from a search with no matches", () => {
  const view = render(<ToolCatalog labels={labels} tools={[]} />);
  expect(screen.getByText("No tools")).toBeTruthy();
  expect(
    view.container.querySelector('[data-illustration="integrations"]'),
  ).toBeTruthy();
  expect(screen.queryByRole("searchbox")).toBeNull();
  view.rerender(
    <ToolCatalog
      labels={labels}
      tools={[{ name: "List", description: "List files", inputs: [] }]}
    />,
  );
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: "unknown" } });
  expect(screen.getByText("No matches")).toBeTruthy();
  expect(
    view.container.querySelector('[data-illustration="search"]'),
  ).toBeTruthy();
  expect(screen.getAllByRole("status")).toHaveLength(1);
  fireEvent.change(input, { target: { value: "" } });
  expect(screen.getByText("List")).toBeTruthy();
  expect(view.container.querySelector("[data-illustration]")).toBeNull();
});
