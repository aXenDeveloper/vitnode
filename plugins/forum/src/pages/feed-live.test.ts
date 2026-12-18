import { expect, it } from "vitest";

import { mapChanged } from "./feed-live";

it("patches all copies of a live card without replacing untouched pages", () => {
  const pages = [
    [1, 2],
    [3, 4],
    [4, 5],
  ];
  const patch = (id: number) =>
    mapChanged(pages, page =>
      mapChanged(page, current => (current === id ? -id : current)),
    );

  expect(patch(7)).toBe(pages);
  const updated = patch(4);
  expect(updated[0]).toBe(pages[0]);
  expect(updated).toEqual([
    [1, 2],
    [3, -4],
    [-4, 5],
  ]);
  expect(pages).toEqual([
    [1, 2],
    [3, 4],
    [4, 5],
  ]);
});
