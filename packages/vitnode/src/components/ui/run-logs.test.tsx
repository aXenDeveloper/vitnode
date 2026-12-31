import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { type RunLogEntry, RunLogs, type RunLogsLabels } from "./run-logs";

const labels: RunLogsLabels = {
  clear: "Clear",
  empty: "Empty",
  levels: { debug: "Debug", error: "Error" },
  levelsTitle: "Levels",
  noMatches: "No matches",
  search: "Search",
  shown: count => `${count} shown`,
  title: "Run logs",
};

const sent: RunLogEntry = {
  id: 1,
  level: "debug",
  message: "Sent",
  source: "Mail",
  timestamp: "12:00",
};

it("keeps the page search and level filter across refreshes", async () => {
  const view = render(<RunLogs entries={[sent]} labels={labels} />);
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "MAIL" },
  });
  expect(screen.getByText("Sent")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Debug/ }));
  expect(screen.getByText("No matches")).toBeTruthy();
  expect(
    screen
      .getByText("No matches")
      .closest('[role="status"]')
      ?.querySelector('[data-illustration="search"] svg'),
  ).toBeTruthy();

  view.rerender(<RunLogs entries={[]} labels={labels} />);
  expect(screen.getByText("Empty")).toBeTruthy();

  view.rerender(
    <RunLogs
      entries={[sent, { ...sent, id: 2, level: "error", message: "Timeout" }]}
      labels={labels}
    />,
  );
  expect(screen.getByText("Timeout")).toBeTruthy();
  expect(screen.getByText("1 shown")).toBeTruthy();
  await waitFor(() => {
    expect(screen.queryByText("Sent")).toBeNull();
  });
});
