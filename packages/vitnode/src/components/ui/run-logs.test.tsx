import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { RunLogs } from "./run-logs";

it("keeps the page search and severity filter across refreshes", () => {
  const labels = {
    title: "Run logs",
    search: "Search",
    errorsOnly: "Errors only",
    empty: "Empty",
    noMatches: "No matches",
  };
  const entry = {
    id: 1,
    source: "Mail",
    status: "Debug",
    isError: false,
    timestamp: "12:00",
    message: "Sent",
  };
  const view = render(<RunLogs labels={labels} entries={[entry]} />);
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "MAIL" },
  });
  expect(screen.getByText("Sent")).toBeTruthy();
  fireEvent.click(screen.getByRole("switch"));
  expect(screen.getByText("No matches")).toBeTruthy();
  const empty = screen.getByRole("status");
  expect(empty.querySelector('[data-illustration="search"] svg')).toBeTruthy();
  view.rerender(<RunLogs labels={labels} entries={[]} />);
  expect(screen.getByRole("status").textContent).toBe("Empty");
  view.rerender(
    <RunLogs
      labels={labels}
      entries={[
        entry,
        { ...entry, id: 2, isError: true, status: "Error", message: "Timeout" },
      ]}
    />,
  );
  expect(screen.getByText("Timeout")).toBeTruthy();
  expect(screen.queryByText("Sent")).toBeNull();
});
