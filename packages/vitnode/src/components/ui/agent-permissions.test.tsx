import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AgentPermissions } from "./agent-permissions";

afterEach(cleanup);

const groups = [
  {
    id: "read",
    label: "Read",
    permissions: [
      { id: "articles", label: "Read articles" },
      { id: "topics", label: "Read topics" },
    ],
  },
];
const labels = {
  count: (granted: React.ReactNode, total: number) => (
    <>
      {granted} of {total}
    </>
  ),
};

it("keeps the grants controlled by the caller", () => {
  const request = vi.fn();
  const view = render(
    <AgentPermissions
      groups={groups}
      labels={labels}
      onValueChange={request}
      value={["articles"]}
    />,
  );
  fireEvent.click(view.getByRole("switch", { name: "Read topics" }));
  expect(request).toHaveBeenCalledWith(["articles", "topics"]);
  expect(
    view
      .getByRole("switch", { name: "Read topics" })
      .getAttribute("aria-checked"),
  ).toBe("false");
  fireEvent.click(view.getByRole("switch", { name: "Read articles" }));
  expect(request).toHaveBeenLastCalledWith([]);
});

it("disables edits when grants are supplied for review only", () => {
  const view = render(
    <AgentPermissions groups={groups} labels={labels} value={["articles"]} />,
  );
  const control = view.getByRole("switch", { name: "Read articles" });
  expect(control.hasAttribute("data-disabled")).toBe(true);
  expect(control.getAttribute("aria-checked")).toBe("true");
});
