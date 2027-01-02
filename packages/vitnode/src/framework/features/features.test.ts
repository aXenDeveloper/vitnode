import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { discoverFeatures } from "./discover";
import {
  featureMessagesOf,
  generateFeaturesSource,
  registerFeaturesSection,
} from "./generate";

let root: string;
const write = (path: string, source: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), source);
};
// What defineFeature and the column builders return is plain data.
const SERVER = `export default {
  title: "Ideas",
  tables: {
    ideas: { columns: { title: { kind: "text", max: 20 } }, read: "everyone" },
    votes: {
      columns: { idea: { kind: "ref", table: "ideas" } },
      read: "everyone",
    },
  },
};`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-features-"));
  write("package.json", "{}");
  write("src/vitnode.api.config.ts", "");
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

describe("discoverFeatures", () => {
  it("finds nothing in an app without src/features", async () => {
    expect(await discoverFeatures(root)).toEqual([]);
  });

  it("gives a feature without a page the tables the built-in one lists", async () => {
    write("src/features/ideas/server.ts", SERVER);

    expect(await discoverFeatures(root)).toMatchObject([
      { hasPage: false, name: "ideas", reads: ["ideas"] },
    ]);
  });

  it("loads what a page takes from useFeature", async () => {
    write("src/features/ideas/server.ts", SERVER);
    write(
      "src/features/ideas/page.tsx",
      `export default function Page() { const { votes: all } = useFeature("ideas"); return all; }`,
    );

    expect(await discoverFeatures(root)).toMatchObject([
      { hasPage: true, reads: ["votes"] },
    ]);
  });

  it.each([
    ["page.tsx", "export default 1", /needs a server\.ts/],
    ["server.ts", "export const a = 1", /export default defineFeature/],
  ])("says how to fix a folder with only %s", async (file, source, message) => {
    write(`src/features/ideas/${file}`, source);

    await expect(discoverFeatures(root)).rejects.toThrow(message);
  });

  it("refuses a page that imports server code, but not its types", async () => {
    const page = `export default function Page() { return null; }`;
    write("src/features/ideas/server.ts", SERVER);
    write(
      "src/features/ideas/page.tsx",
      `import type feature from "./server";\n${page}`,
    );
    await expect(discoverFeatures(root)).resolves.toHaveLength(1);

    write(
      "src/features/ideas/page.tsx",
      `import feature from "./server";\n${page}`,
    );
    await expect(discoverFeatures(root)).rejects.toThrow("Remove the import");
  });

  it("points an app without its own API at plugins", async () => {
    write("src/features/ideas/server.ts", SERVER);
    await rm(join(root, "src/vitnode.api.config.ts"));

    await expect(discoverFeatures(root)).rejects.toThrow("Make it a plugin");
  });
});

describe("a feature in a package", () => {
  const installPackage = (files: Record<string, string> = {}) => {
    write(
      "package.json",
      '{"dependencies":{"vitnode-plugin-ideas":"*","hono":"5"}}',
    );
    const dir = "node_modules/vitnode-plugin-ideas";
    write(
      `${dir}/package.json`,
      '{"exports":{"./server":"./server.ts"},"vitnode":{"feature":"ideas"}}',
    );
    write(`${dir}/server.ts`, SERVER);
    for (const [file, source] of Object.entries(files)) {
      write(`${dir}/${file}`, source);
    }
  };

  it("is imported by its name, next to those in src/features", async () => {
    installPackage();
    write("src/features/notes/server.ts", SERVER);
    const features = await discoverFeatures(root);

    expect(features.map(({ name }) => name)).toEqual(["ideas", "notes"]);
    expect(registerFeaturesSection(features, "UTC")).toContain(
      "from 'vitnode-plugin-ideas/server'",
    );
  });

  it("can't have the name of another one", async () => {
    installPackage();
    write("src/features/ideas/server.ts", SERVER);

    await expect(discoverFeatures(root)).rejects.toThrow(
      "src/features/ideas and node_modules/vitnode-plugin-ideas",
    );
  });

  it.each([
    [
      "imports from the app",
      { "lib/a.ts": 'import { b } from "@/b";' },
      'lib/a.ts: imports "@/b"',
    ],
    [
      "has a page nobody can import",
      { "page.tsx": "export default function Page() {}" },
      '"./page"',
    ],
  ])("says what to do when it %s", async (_, files, message) => {
    installPackage(files);

    await expect(discoverFeatures(root)).rejects.toThrow(message);
  });
});

it("generates the same files for the same features, and none of it without any", async () => {
  write("src/features/ideas/server.ts", SERVER);
  const features = await discoverFeatures(root);

  expect(registerFeaturesSection([], "UTC")).toBe("");
  expect(registerFeaturesSection(features, "UTC")).toContain(
    "import feature0 from '../features/ideas/server'",
  );
  expect(generateFeaturesSource(features)).toContain("page: null");
});

it("leaves a table with a page of its own off the main page", async () => {
  write(
    "src/features/ideas/server.ts",
    `export default {
  title: "Ideas",
  pages: { contests: { table: "contests", title: "Contests" } },
  tables: {
    ideas: { columns: { title: { kind: "text" } }, read: "everyone" },
    contests: { columns: { title: { kind: "text" } }, read: "everyone" },
  },
};`,
  );

  await expect(discoverFeatures(root)).resolves.toMatchObject([
    { reads: ["ideas"] },
  ]);
});

it("gives a feature's other pages and row pages to its routes and menus", async () => {
  write(
    "src/features/ideas/server.ts",
    `export default {
  title: "Ideas",
  pages: { done: { table: "ideas", title: "Done ideas", where: { state: "done" }, nav: true } },
  tables: {
    ideas: {
      columns: {
        title: { kind: "text", max: 20 },
        state: { kind: "choice", options: ["new", "done"], default: "new" },
      },
      read: "everyone",
      rowPages: true,
    },
  },
};`,
  );
  const features = await discoverFeatures(root);
  const source = generateFeaturesSource(features);

  expect(source).toContain(
    `pages: [{"name":"done","nav":true,"table":"ideas","where":{"state":"done"}}]`,
  );
  expect(source).toContain(`rowPages: ["ideas"]`);
  expect(source).toContain(`searchTitles: {"ideas":"Ideas"}`);
  expect(Object.values(featureMessagesOf(features))[0]).toMatchObject({
    nav: { ideas: "Ideas", ideas__done: "Done ideas" },
  });
});

it("gives administrators a page for each table with something to look through", async () => {
  write("src/features/ideas/server.ts", SERVER);
  const features = await discoverFeatures(root);

  expect(generateFeaturesSource(features)).toContain(`admin: ["ideas"]`);
  expect(Object.values(featureMessagesOf(features))[0]).toMatchObject({
    tables: { ideas: { ideas: "Ideas" } },
  });
});

it("puts a contact form behind what the site is about", async () => {
  write(
    "src/features/contact/server.ts",
    `export default {
  title: "Contact",
  tables: {
    messages: { columns: { text: { kind: "text" } }, create: "everyone", read: "staff" },
  },
};`,
  );
  write("src/features/ideas/server.ts", SERVER);

  expect((await discoverFeatures(root)).map(({ name }) => name)).toEqual([
    "ideas",
    "contact",
  ]);
});
