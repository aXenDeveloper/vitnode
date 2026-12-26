import { describe, expect, it } from "vitest";

import { createCatalog, deploymentConflicts } from "./catalog";
import { pagePath, save } from "./schema";

const manifest = {
  closedFolders: ["locked"],
  folders: ["guides", "locked"],
  paths: ["guides/start"],
  version: "fixture",
};

describe("documentation URL ownership", () => {
  const catalog = createCatalog({ manifest });
  it("keeps repository pages, folders and explicit navigation closed to writes", () => {
    for (const path of ["guides/START", "guides", "locked/new"]) {
      expect(() => catalog.assertOpen(path)).toThrow();
    }
    expect(() => catalog.assertOpen("guides/help")).not.toThrow();
  });

  it("ignores file reservations only in AdminCP-only mode", () => {
    expect(() =>
      createCatalog({ manifest, source: "admin" }).assertOpen("guides/start"),
    ).not.toThrow();
    expect(() =>
      createCatalog({ manifest, source: "files" }).assertOpen("guides/help"),
    ).toThrow();
  });

  it("rejects an activation that strands a translation or takes a retired address", () => {
    expect(
      deploymentConflicts(
        catalog,
        [
          { kind: "folder", locale: "en", path: "help" },
          { kind: "page", locale: "en", path: "help/faq" },
          { kind: "page", locale: "pl", path: "help/pomoc" },
          { kind: "page", locale: "en", path: "removed/article" },
        ],
        ["guides/start"],
      ),
    ).toEqual(["help/pomoc", "removed/article", "guides/start"]);
  });

  it.each([
    "../start",
    "/start",
    "start//here",
    "guides/index",
    "search",
    "x.md",
    "x%2fy",
  ])("refuses noncanonical and reserved URL %s", path =>
    expect(pagePath.safeParse(path).success).toBe(false),
  );

  it("blocks active URLs and unversioned updates", () => {
    const link = {
      path: "manual",
      locale: "en",
      kind: "link",
      title: "Manual",
      description: "",
      icon: "",
      position: 0,
      href: "/manual",
      content: { type: "doc", content: [{ type: "paragraph" }] },
    };
    expect(save.safeParse(link).success).toBe(true);
    for (const href of [
      "javascript:alert(1)",
      "//elsewhere.example",
      "/\\elsewhere.example",
    ]) {
      expect(save.safeParse({ ...link, href }).success).toBe(false);
    }
    expect(save.safeParse({ ...link, id: 7 }).success).toBe(false);
  });
});
