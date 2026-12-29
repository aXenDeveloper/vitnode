import { describe, expect, it } from "vitest";

import { adjacentReactionRow } from "./picker-navigation";

describe("vertical keyboard navigation in a reaction picker", () => {
  it.each([
    { from: 1, direction: "down", to: 5 },
    { from: 5, direction: "up", to: 1 },
    { from: 7, direction: "down", to: 9 },
    { from: 9, direction: "down", to: 1 },
    { from: 3, direction: "up", to: 9 },
  ] as const)(
    "moves $direction from $from to $to in a partial grid",
    ({ from, direction, to }) => {
      expect(adjacentReactionRow(from, 10, 4, direction)).toBe(to);
    },
  );

  it("stays put in a single row", () => {
    expect(adjacentReactionRow(2, 4, 4, "up")).toBe(2);
  });
});
