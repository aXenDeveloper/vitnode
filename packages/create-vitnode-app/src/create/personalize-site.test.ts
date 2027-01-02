import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

import { personalizeSite, titleOf } from "./personalize-site.js";

const templates = fileURLToPath(
  new URL("../../copy-of-vitnode-app", import.meta.url),
);

let root = "";
const read = (path: string) => readFileSync(join(root, path), "utf-8");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-site-"));
  cpSync(join(templates, "root"), root, { recursive: true });
  cpSync(join(templates, "api-single-app"), root, { recursive: true });
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

it("puts the name, description, color and plugins where the site shows them", async () => {
  const title = 'Golden "Crumb" $& Sons';
  await personalizeSite({
    appDirs: [root, root],
    color: "#b45309",
    description: "Bread, baked daily.",
    font: "serif",
    plugins: ["forum", "blog"],
    theme: "dark",
    title,
  });

  const quoted = JSON.stringify(title);
  for (const path of [
    "src/components/logo.tsx",
    "src/vitnode.api.config.ts",
    "src/vitnode.config.ts",
  ]) {
    expect(read(path)).toContain(quoted);
    expect(read(path)).not.toContain("{{");
  }
  expect(read("src/styles.css")).toContain("--brand: #b45309;");
  expect(read("src/styles.css")).toContain("--heading-font: ui-serif");
  expect(read("src/vitnode.config.ts")).toContain('defaultTheme: "dark"');
  expect(read("public/icon.svg")).toContain("rect{fill:#b45309}");
  expect(read("public/icon.svg")).toContain(">G</text>");
  const home = read("src/routes/_main/index.tsx");
  expect(home).toContain(
    'import { ChatsIcon, NewspaperIcon } from "@phosphor-icons/react/ssr";',
  );
  expect(home).toContain('href: "/forum"');
  expect(home.indexOf("<LatestTopics")).toBeLessThan(
    home.indexOf("<LatestArticles"),
  );
  const modules = [
    ...home.matchAll(/^import .* from "((?!@\/)[^"]+)";$/gm),
  ].map(([, name]) => name);
  expect(modules).toContain("@vitnode/blog/blocks");
  expect(modules).toContain("@vitnode/forum/blocks");
  expect(modules).toEqual([...modules].sort());
});

it("links to nothing of a plugin on a site without any", async () => {
  await personalizeSite({
    appDirs: [root],
    color: undefined,
    description: "Plain.",
    font: undefined,
    plugins: [],
    theme: undefined,
    title: "Plain",
  });

  const home = read("src/routes/_main/index.tsx");
  expect(read("public/icon.svg")).not.toContain("{{");
  expect(read("src/styles.css")).toContain("--heading-font: inherit;");
  expect(home).toContain("<Hero {...home} />");
  expect(home).not.toMatch(/blocks|CompassIcon|discover/);
  expect(read("src/vitnode.config.ts")).toContain("header: [],");
  expect(read("src/vitnode.config.ts")).not.toContain("CompassIcon");
});

it("names a site after its folder", () => {
  expect(titleOf("golden-crumb")).toBe("Golden Crumb");
  expect(titleOf("-")).toBe("My site");
});
