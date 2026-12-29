import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { TranslatePanel } from "./translate-panel";

it("folds the source without resetting the draft or requesting translation", () => {
  const translate = vi.fn();
  const panel = render(
    <TranslatePanel
      action={
        <button onClick={translate} type="button">
          Translate
        </button>
      }
      hideSourceLabel="Hide source"
      showSourceLabel="Show source"
      source={{
        content: <p>Good morning</p>,
        label: "English",
        locale: "en",
        preview: "Morning",
      }}
      target={{ label: "Polski", locale: "pl" }}
    >
      <textarea aria-label="Draft" />
    </TranslatePanel>,
  );
  expect(
    panel.getByText("Good morning").closest("[lang]")?.getAttribute("lang"),
  ).toBe("en");
  const draft = panel.getByRole("textbox");
  fireEvent.change(draft, { target: { value: "Dzień dobry" } });
  fireEvent.click(panel.getByRole("button", { name: "Hide source" }));
  expect(panel.getByText("Morning").getAttribute("lang")).toBe("en");
  fireEvent.click(panel.getByRole("button", { name: "Show source" }));
  expect(panel.getByDisplayValue("Dzień dobry")).toBe(draft);
  expect(draft.closest("[lang]")?.getAttribute("lang")).toBe("pl");
  expect(translate).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole("button", { name: "Translate" }));
  expect(translate).toHaveBeenCalledTimes(1);
});
