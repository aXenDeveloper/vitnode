import { describe, expect, it } from "vitest";

import type { DocItem } from "../api/types";

import { catalog, localizedFiles } from "./catalog";
import { docsHeadings, richTextMarkdown } from "./rich-text";

const page = (path: string, position = 0): DocItem => ({
  id: position + 1,
  kind: "page",
  title: path,
  description: "",
  icon: "",
  path,
  position,
  locale: "en",
  updatedAt: "2026-01-01T10:00:00Z",
  href: "",
});

describe("public documentation", () => {
  it("uses the repository order and fills only the designated slots", () => {
    const files = localizedFiles(
      [
        { path: "", title: "Home", file: "index.mdx" },
        { path: "start/setup", title: "Setup", file: "start/setup.mdx" },
        { path: "start/install", title: "Install", file: "start/install.mdx" },
      ],
      "en",
    );
    const { root, byPath } = catalog(
      "/help",
      files,
      [
        { path: "", pages: ["index", "start"] },
        { path: "start", pages: ["install", "...", "!setup"] },
      ],
      [page("start/faq"), page("other")],
    );
    expect(root.children?.map(item => item.name)).toEqual(["Home", "start"]);
    expect(byPath.get("start")?.children?.map(item => item.href)).toEqual([
      "/help/start/install",
      "/help/start/faq",
    ]);
  });

  it("orders the editor's folder independently of the containing file tree", () => {
    const { byPath } = catalog(
      "/help",
      new Map(),
      [],
      [{ ...page("faq"), kind: "folder" }, page("faq/a", 2), page("faq/b", 1)],
    );
    expect(byPath.get("faq")?.children?.map(item => item.path)).toEqual([
      "faq/b",
      "faq/a",
    ]);
  });

  it("prefers an exact locale even when a neutral file is visited later", () => {
    const files = [
      {
        path: "setup",
        title: "Instalacja",
        locale: "pl",
        file: "setup.pl.mdx",
      },
      { path: "setup", title: "Setup", file: "setup.mdx" },
    ];
    expect(localizedFiles(files, "pl").get("setup")?.title).toBe("Instalacja");
    expect(localizedFiles(files, "en").get("setup")?.title).toBe("Setup");
  });

  it("keeps repeated headings distinct and ignores tab labels", () => {
    const heading = {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: "Čaj" }],
    };
    expect(
      docsHeadings({
        type: "doc",
        content: [
          heading,
          { type: "blockquote", content: [heading] },
          { ...heading },
        ],
      }).map(entry => entry.url),
    ).toEqual(["#doc-caj", "#doc-caj-2"]);
  });

  it("keeps code fences intact and drops unsafe editor links and spoilers", () => {
    const markdown = richTextMarkdown({
      type: "doc",
      content: [
        {
          type: "text",
          text: "Help",
          marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
        },
        { type: "codeBlock", content: [{ type: "text", text: "```" }] },
        { type: "spoiler", content: [{ type: "text", text: "private" }] },
      ],
    });
    expect(markdown.trim()).toBe("Help\n\n````\n```\n````");
  });
});
