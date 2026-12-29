import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { MostErrored } from "./most-errored";

it("ranks repeated errors, preserves ties and includes hidden sources in each share", () => {
  const title = "Errors by job";
  const view = render(
    <MostErrored
      limit={2}
      sources={["Search", "Mail", "Archive", "Mail"]}
      title={title}
    />,
  );
  const rows = screen.getAllByRole("listitem");
  expect(rows.map(row => row.querySelector("bdi")?.textContent)).toEqual([
    "Mail",
    "Search",
  ]);
  expect(screen.getByText("50%")).toBeTruthy();
  view.rerender(<MostErrored sources={[]} title={title} />);
  expect(screen.queryByRole("region", { name: title })).toBeNull();
});
