import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { resolveDocsOptions } from "./options";
import { scanDocs } from "./scan";

const roots: string[] = [];
function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "vitnode-docs-"));
  roots.push(root);
  for (const [file, value] of Object.entries(files)) {
    const path = join(root, "content/docs", file);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, value);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

const page = "---\ntitle: Guide\n---\n## Install";

it("keeps explicit lists closed, honors ... and strips route groups", () => {
  const root = fixture({
    "meta.json": '{"pages":["start"]}',
    "(tutorials)/start/meta.json": '{"pages":["index","..."]}',
    "(tutorials)/start/index.mdx": page,
    "(tutorials)/start/faq.mdx": page,
  });
  const result = scanDocs(root);
  expect(result.manifest.closedFolders).toEqual([""]);
  expect(result.manifest.paths.sort()).toEqual(["start", "start/faq"]);
  expect(result.files[0]?.file).toBe("(tutorials)/start/faq.mdx");
  expect(result.manifest.version).toBe(scanDocs(root).manifest.version);
});

it("blocks collisions after resolving index pages and route groups", () => {
  const root = fixture({ "faq.mdx": page, "(a)/faq/index.mdx": page });
  expect(() => scanDocs(root)).toThrow("Duplicate URL");
});

it("does not read MDX in admin mode", () => {
  const root = fixture({ "bad.mdx": "No frontmatter" });
  expect(scanDocs(root, { source: "admin" }).files).toEqual([]);
  expect(() => scanDocs(root)).toThrow("frontmatter");
});

it("allows a new hybrid install, rejects missing explicit paths and invalid mounts", () => {
  const root = fixture({});
  expect(scanDocs(root).files).toEqual([]);
  expect(() => scanDocs(root, { source: "files" })).toThrow("not found");
  expect(() => scanDocs(root, { dir: "../private" })).toThrow("inside");
  expect(() => resolveDocsOptions({ baseUrl: "//example.com" })).toThrow();
});

it("gives a localized file the same path as its neutral page", () => {
  const root = fixture({
    "faq.mdx": page,
    "faq.pl.mdx": "---\ntitle: Pytania\nlocale: pl\n---\n## Start",
  });
  const result = scanDocs(root);
  expect(result.manifest.paths).toEqual(["faq"]);
  expect(result.files.map(file => file.locale)).toEqual([undefined, "pl"]);
});
