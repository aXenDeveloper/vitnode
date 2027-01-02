import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { writeNames } from "./write-names";

let root: string;
const MESSAGES = "src/locales/app/en.json";
const ROUTE = "src/routes/_main/index.tsx";
const write = (path: string, source: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), source);
};
const read = (path: string) => readFileSync(join(root, path), "utf8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-names-"));
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

it("calls a plugin by the site's own name wherever visitors read it", () => {
  write(MESSAGES, '{ "app": { "menu": { "about": "About" } } }');
  write(
    ROUTE,
    `links={[
  { href: "/blog", icon: NewspaperIcon, label: "Read the blog" },
  { href: "/forum", icon: ChatsIcon, label: "Open the forum" },
]}`,
  );
  const blog = {
    messages: {
      "@vitnode/blog": {
        admin: { title: "Blog" },
        list: { empty: "The blog is empty", page: "Blog - page {page}" },
        title: "Blog",
      },
      "@vitnode/blog:posts": "Articles",
    },
    name: "News",
    pluginId: "@vitnode/blog",
  };

  expect(writeNames([blog], root)).toEqual([MESSAGES, ROUTE]);
  expect(JSON.parse(read(MESSAGES))).toEqual({
    "@vitnode/blog": { list: { page: "News - page {page}" }, title: "News" },
    app: { menu: { about: "About" } },
  });
  expect(read(ROUTE)).toContain('label: "News"');
  expect(read(ROUTE)).toContain('label: "Open the forum"');
  expect(writeNames([blog], root)).toEqual([]);
});
