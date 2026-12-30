import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RetryTimeline, type RetryTimelineProps } from "./retry-timeline";

const labels: RetryTimelineProps["labels"] = {
  attempt: number => `Attempt ${number}`,
  attempts: "Attempts",
  countdown: time => <>in {time}</>,
  statuses: {
    cancelled: "Cancelled",
    failed: "Failed",
    held: "On hold",
    running: "Running",
    succeeded: "Succeeded",
    waiting: "Waiting",
  },
};

const START = Date.UTC(2026, 2, 10, 12);
const FAILED: RetryTimelineProps["attempts"] = [
  {
    details: "Timed out",
    durationMs: 1000,
    startedAt: START,
    status: "failed",
  },
  {
    details: "Connection refused",
    durationMs: 1000,
    startedAt: START + 3000,
    status: "failed",
  },
];

const timeline = (props: Omit<RetryTimelineProps, "labels">) => (
  <IntlProvider locale="en" messages={{}} timeZone="UTC">
    <RetryTimeline labels={labels} {...props} />
  </IntlProvider>
);
const checked = () =>
  screen.getByRole("radio", { checked: true }).getAttribute("aria-label");

beforeEach(() => {
  vi.useFakeTimers({ now: START + 4000 });
});

afterEach(() => {
  vi.useRealTimers();
});

it("picks the newest attempt and lets the keyboard read earlier ones", () => {
  const view = render(
    timeline({
      attempts: FAILED,
      next: { at: START + 8000, waitMs: 4000 },
    }),
  );
  expect(checked()).toBe("Attempt 3, Waiting");

  fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "Home" });
  expect(checked()).toBe("Attempt 1, Failed");
  expect(screen.getByText("Timed out")).toBeTruthy();

  view.rerender(
    timeline({
      attempts: [...FAILED, { startedAt: START + 8000, status: "failed" }],
      next: { heldMs: 6000, waitMs: 8000 },
    }),
  );
  expect(checked()).toBe("Attempt 4, On hold");
});

it("keeps a held countdown still", () => {
  render(timeline({ attempts: FAILED, next: { heldMs: 6000, waitMs: 8000 } }));
  const next = () => screen.getByRole("radiogroup").textContent;
  const before = next();
  vi.advanceTimersByTime(3000);
  expect(next()).toBe(before);
});
