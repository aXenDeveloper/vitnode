import { describe, expect, it } from "vitest";

import type { AdminDocItem } from "@/api/types";

import { emptyPage, filterRows, makeTree, reorderItems, slug } from "./tree";

const page = (id: number, path: string): AdminDocItem => ({
  ...emptyPage("en", "", id),
  id,
  version: 3,
  path,
  title: path,
  updatedAt: "2026-01-01T00:00:00Z",
  status: "draft",
});

describe("documentation outline", () => {
  it("preserves repository slots and ancestors of filtered drafts", () => {
    const rows = makeTree(
      [{ path: "start/install", file: "start/install.mdx", title: "Install" }],
      [{ path: "start", pages: ["install", "..."] }],
      [page(4, "start/faq")],
      "en",
    );
    expect(rows[0]?.source).toBe("mixed");
    expect(rows[0]?.children.map(row => row.path)).toEqual([
      "start/install",
      "start/faq",
    ]);
    expect(
      filterRows(rows, "faq", "admin", "draft")[0]?.children.map(
        row => row.path,
      ),
    ).toEqual(["start/faq"]);
    expect(reorderItems(rows[0]?.children ?? [], 0, 1)).toEqual([]);
  });

  it("sends a version for each sibling moved by the keyboard or a drop", () => {
    const rows = makeTree([], [], [page(1, "z"), page(2, "a")], "en");
    expect(reorderItems(rows, 1, 0)).toEqual([
      { id: 2, position: 10, version: 3 },
      { id: 1, position: 20, version: 3 },
    ]);
  });

  it("makes a URL segment from a Polish title", () => {
    expect(slug("  Łączenie z bazą! ")).toBe("laczenie-z-baza");
  });
});
