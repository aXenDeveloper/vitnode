import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AgentPermissions } from "./agent-permissions";

afterEach(cleanup);

const labels = { granted: "Role grants access", ungranted: "No role grant" };

it("keeps the grant and the status controlled by the caller", () => {
  const request = vi.fn();
  const view = render(
    <AgentPermissions
      aria-label="MCP"
      checked={false}
      labels={labels}
      onCheckedChange={request}
    />,
  );
  fireEvent.click(view.getByRole("switch", { name: "MCP" }));
  expect(request).toHaveBeenCalledWith(true);
  expect(view.getByRole("status").textContent).toBe(labels.ungranted);
  expect(view.getByRole("switch").getAttribute("aria-checked")).toBe("false");
});

it("disables edits when a grant is supplied for review only", () => {
  const view = render(
    <AgentPermissions aria-label="MCP" checked labels={labels} />,
  );
  const control = view.getByRole("switch", { name: "MCP" });
  expect(control.hasAttribute("data-disabled")).toBe(true);
  expect(view.getByRole("status").textContent).toBe(labels.granted);
});
