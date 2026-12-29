import { render } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { expect, it } from "vitest";

import { RetryTimeline, type RetrySnapshot } from "./retry-timeline";

const labels = {
  attempts: "Attempts",
  availableAt: "Available at",
  createdAt: "Created at",
  finished: "Finished",
  lastError: "Last error",
  started: "Started",
};

const job: RetrySnapshot = {
  attempts: 2,
  availableAt: "2026-03-10T12:05:00.000Z",
  createdAt: "2026-03-10T12:00:00.000Z",
  lastError: "Delivery timed out",
  maxAttempts: 3,
  status: "pending",
};

const timeline = (snapshot: RetrySnapshot) => (
  <IntlProvider locale="en" messages={{}} timeZone="UTC">
    <RetryTimeline job={snapshot} labels={labels} />
  </IntlProvider>
);

it("distinguishes availability from a worker claim and never invents start times for earlier attempts", () => {
  const view = render(timeline(job));
  const timestamps = () =>
    Array.from(view.container.querySelectorAll("time"), time =>
      time.getAttribute("datetime"),
    );

  expect(timestamps()).toEqual([job.createdAt, job.availableAt]);
  expect(view.getAllByRole("listitem")).toHaveLength(3);
  expect(view.getByText("Delivery timed out")).toBeTruthy();

  const reservedAt = "2026-03-10T12:07:00.000Z";
  view.rerender(
    timeline({ ...job, attempts: 3, reservedAt, status: "processing" }),
  );
  expect(timestamps()).toEqual([job.createdAt, reservedAt]);

  const completedAt = "2026-03-10T12:08:00.000Z";
  view.rerender(
    timeline({
      ...job,
      attempts: 3,
      completedAt,
      lastError: null,
      status: "completed",
    }),
  );
  expect(timestamps()).toEqual([job.createdAt, completedAt]);
  expect(view.queryByText("Delivery timed out")).toBeNull();
});
