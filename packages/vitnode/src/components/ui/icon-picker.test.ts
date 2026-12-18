import { SITE_NAVIGATION_ICON_IDS } from "@vitnode/api/lib/site-navigation-display";
import { describe, expect, it } from "vitest";

import { loadPhosphorIconCatalog } from "./icon-catalog";
import { nextIconIndex } from "./icon-picker";

const move = (key: string, index: number, isRtl = false) =>
  nextIconIndex({ columns: 8, count: 20, index, isRtl, key });

describe("nextIconIndex", () => {
  it("walks the grid one cell or one row at a time", () => {
    expect(move("ArrowRight", 3)).toBe(4);
    expect(move("ArrowLeft", 3)).toBe(2);
    expect(move("ArrowDown", 3)).toBe(11);
    expect(move("ArrowUp", 11)).toBe(3);
  });

  it("stays put at the edges instead of wrapping off the grid", () => {
    expect(move("ArrowLeft", 0)).toBe(0);
    expect(move("ArrowUp", 2)).toBe(2);
    expect(move("ArrowDown", 15)).toBe(15);
    expect(move("ArrowRight", 19)).toBe(19);
  });

  it("jumps to the start and end of the row, stopping at the last icon", () => {
    expect(move("Home", 13)).toBe(8);
    expect(move("End", 9)).toBe(15);
    expect(move("End", 17)).toBe(19);
  });

  it("mirrors left and right in a right-to-left layout", () => {
    expect(move("ArrowRight", 3, true)).toBe(2);
    expect(move("ArrowLeft", 3, true)).toBe(4);
  });

  it("ignores keys that do not navigate", () => {
    expect(move("Enter", 3)).toBeNull();
  });
});

describe("Phosphor icon catalog", () => {
  it("preserves saved menu IDs while restricting and deduplicating options", async () => {
    const catalog = await loadPhosphorIconCatalog();
    expect(catalog.allowed(SITE_NAVIGATION_ICON_IDS)).toStrictEqual(
      [...SITE_NAVIGATION_ICON_IDS].sort(),
    );
    expect(
      catalog.allowed(["home", "constructor", "home", "missing-icon"]),
    ).toStrictEqual(["home"]);
    expect(catalog.canonicalIconName("home")).toBe("house");
    expect(catalog.names).not.toContain("home");
  });

  it("searches by tags, canonical names and restricted IDs", async () => {
    const catalog = await loadPhosphorIconCatalog();
    expect(catalog.matches("bell", ["notifications", "bell"])).toBe(true);
    expect(catalog.matches("home", ["home", "house"])).toBe(true);
    expect(catalog.matches("bell", ["nonexistent"])).toBe(false);
  });
});
