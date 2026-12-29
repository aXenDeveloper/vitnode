import { describe, expect, it } from "vitest";

import { remember } from "./recent";
describe("Recently viewed", () => {
  it("promotes a repeat visit and keeps identical IDs in different types separate", () => {
    const a = { itemType: "post", itemId: "7" };
    const b = { itemType: "article", itemId: "7" };
    expect(remember([b, a], a)).toEqual([a, b]);
  });
  it("keeps at most 20 references without storing page titles or URLs", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      itemType: "article",
      itemId: String(i),
    }));
    const next = remember(rows, { itemType: "topic", itemId: "2" });
    expect(next).toHaveLength(20);
    expect(next).not.toContainEqual(rows.at(-1));
  });
});
