import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { MostErrored } from "./most-errored";

const labels = {
  failed: "failed",
  of: (total: number) => `of ${total}`,
  total: (total: number) => `of ${total} runs`,
};

it("ranks sources, preserves ties and counts hidden sources in the total", () => {
  const title = "Errors by job";
  const view = render(
    <MostErrored
      labels={labels}
      limit={2}
      sources={[
        { failed: 1, id: "search", name: "Search", total: 5 },
        { failed: 2, id: "mail", name: "Mail", total: 10 },
        { failed: 1, id: "archive", name: "Archive", total: 5 },
      ]}
      title={title}
    />,
  );
  const rows = screen.getAllByRole("listitem");
  expect(rows.map(row => row.querySelector("bdi")?.textContent)).toEqual([
    "Mail",
    "Search",
  ]);
  expect(screen.getByText("of 20 runs")).toBeTruthy();
  view.rerender(<MostErrored labels={labels} sources={[]} title={title} />);
  expect(screen.queryByRole("region", { name: title })).toBeNull();
});
