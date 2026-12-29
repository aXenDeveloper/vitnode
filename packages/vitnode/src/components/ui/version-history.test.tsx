import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { VersionHistory } from "./version-history";

it("marks the revision being read independently of publication order", () => {
  const entries = [
    {
      id: 2,
      label: "Version 2",
      link: <a href="/terms/versions/2" />,
      status: "Effective",
    },
    {
      id: 1,
      label: "Version 1",
      link: <a href="/terms/versions/1" />,
      status: "Archived",
    },
  ];
  const view = render(<VersionHistory currentId={1} entries={entries} />);

  expect(view.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
    "/terms/versions/2",
    "/terms/versions/1",
  ]);
  expect(view.getByRole("link", { current: "page" }).textContent).toContain(
    "Archived",
  );

  view.rerender(<VersionHistory currentId={2} entries={entries} />);
  expect(view.getByRole("link", { current: "page" }).textContent).toContain(
    "Effective",
  );

  view.rerender(<VersionHistory currentId={2} entries={entries.slice(1)} />);
  expect(view.queryByRole("link", { current: "page" })).toBeNull();
});
