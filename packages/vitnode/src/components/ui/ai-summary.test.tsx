import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AiSummary } from "./ai-summary";

afterEach(cleanup);

const labels = {
  lessLabel: "Show less",
  messagesLabel: "Messages",
  moreLabel: (count: number) => `+ ${count} more`,
  source: "Release",
};

it("keeps source navigation and dismissal independent of the disclosure", () => {
  const dismiss = vi.fn();
  const jump = vi.fn();
  render(
    <AiSummary
      {...labels}
      action={
        <button onClick={dismiss} type="button">
          Dismiss
        </button>
      }
      headline="Ship on Friday"
      messages={[
        {
          author: "Ada",
          id: 1,
          text: (
            <button onClick={jump} type="button">
              Message 1
            </button>
          ),
        },
        { author: "Noah", id: 2, text: "Works for me" },
      ]}
      previewCount={1}
    />,
  );
  const more = screen.getByRole("button", { name: "+ 1 more" });
  fireEvent.click(screen.getByRole("button", { name: "Message 1" }));
  expect(jump).toHaveBeenCalledTimes(1);
  expect(more.getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByText("Works for me").closest("li")?.inert).toBe(true);
  fireEvent.click(more);
  expect(more.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Works for me").closest("li")?.inert).toBe(false);
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("shows the supplied empty state until there is a summary", () => {
  const props = { ...labels, emptyState: "No highlights", messages: [] };
  const { rerender } = render(<AiSummary {...props} />);
  expect(screen.getByText("No highlights")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();

  rerender(<AiSummary {...props} status="summarizing" />);
  expect(screen.queryByText("No highlights")).toBeNull();
  rerender(<AiSummary {...props} headline="<b>Ship</b> on Friday" />);
  expect(screen.getByRole("heading", { level: 4 }).textContent).toBe(
    "<b>Ship</b> on Friday",
  );
});
