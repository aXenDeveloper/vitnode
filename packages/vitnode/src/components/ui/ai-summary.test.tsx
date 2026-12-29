import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AiSummary } from "./ai-summary";

afterEach(cleanup);

it("keeps source navigation and dismissal independent of the disclosure", () => {
  const dismiss = vi.fn();
  const jump = vi.fn();
  render(
    <AiSummary
      action={
        <button onClick={dismiss} type="button">
          Dismiss
        </button>
      }
      emptyState="No highlights"
      sections={[
        { id: "questions", items: [], title: "Questions" },
        {
          id: "topics",
          items: [
            {
              id: 1,
              sources: (
                <button onClick={jump} type="button">
                  Source 1
                </button>
              ),
              text: "Ship on Friday",
            },
          ],
          title: "Topics",
        },
      ]}
      title="Summary"
    />,
  );
  expect(screen.queryByText("Questions")).toBeNull();
  const toggle = screen.getByRole("button", { name: "Summary" });
  fireEvent.click(screen.getByRole("button", { name: "Source 1" }));
  expect(jump).toHaveBeenCalledTimes(1);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("button", { name: "Source 1" })).toBeNull();
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("shows the supplied empty state when all sections are empty", () => {
  render(
    <AiSummary
      emptyState="No highlights"
      sections={[{ id: "topics", items: [], title: "Topics" }]}
      title="Summary"
    />,
  );
  expect(screen.getByText("No highlights")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});
