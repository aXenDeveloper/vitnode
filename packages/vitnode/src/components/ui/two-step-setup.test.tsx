import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { TwoStepSetup } from "./two-step-setup";

it("announces the current step and clears completion when setup expires", () => {
  const progress = (step: 1 | 2) => (
    <TwoStepSetup
      completedLabel="Complete"
      label="Setup progress"
      step={step}
      steps={["Verify identity", "Connect app"]}
    />
  );
  const view = render(progress(1));
  const current = () => view.getByRole("listitem", { current: "step" });

  expect(current().textContent).toContain("Verify identity");
  expect(view.queryByRole("button")).toBeNull();

  view.rerender(progress(2));
  expect(current().textContent).toContain("Connect app");
  expect(view.getByRole("list").textContent).toContain(
    "Verify identity Complete",
  );

  view.rerender(progress(1));
  expect(current().textContent).toContain("Verify identity");
  expect(view.queryByText("Complete")).toBeNull();
});
