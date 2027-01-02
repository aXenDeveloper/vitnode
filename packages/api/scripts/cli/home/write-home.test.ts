import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { findHomeRoot, writeHome } from "./write-home";

const EMPTY = "export const home: HomeContent = {};\n";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "vitnode-home-"));
  mkdirSync(join(dir, "web/src"), { recursive: true });
  mkdirSync(join(dir, "api/src"), { recursive: true });
  writeFileSync(join(dir, "web/src/home.ts"), EMPTY);
  writeFileSync(join(dir, "web/src/styles.css"), ":root { --brand: #b45309; }");
});

afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

const loadIcon = async (name: string) =>
  Promise.resolve(name === "bread" ? { node: ["M1", "M2"] } : undefined);

it("finds the site of an API on its own", () => {
  expect(findHomeRoot(join(dir, "web"))).toBe(join(dir, "web"));
  expect(findHomeRoot(join(dir, "api"))).toBe(join(dir, "web"));
  expect(findHomeRoot(dir)).toBeNull();
});

it("writes the texts and the browser icon, once", async () => {
  const root = join(dir, "web");
  const home = {
    icon: "bread",
    sections: { "What we bake": [{ name: "Loaf", price: "€6" }] },
  };

  expect(await writeHome({ home, loadIcon, root })).toEqual({
    kept: [],
    written: ["src/home.ts", "public/icon.svg"],
  });
  expect(readFileSync(join(root, "src/home.ts"), "utf8")).toContain(
    `export const home: HomeContent = {
  icon: "bread",
  sections: {
    "What we bake": [
      {
        name: "Loaf",
        price: "€6",
      },
    ],
  },
};`,
  );
  const icon = readFileSync(join(root, "public/icon.svg"), "utf8");
  expect(icon).toContain("rect{fill:#b45309}");
  expect(icon).toContain('<path opacity=".2" d="M1"/><path d="M2"/>');
  expect(await writeHome({ home, loadIcon, root })).toEqual({
    kept: [],
    written: [],
  });
});

it("writes over its own files only", async () => {
  const root = join(dir, "web");
  const file = join(root, "src/home.ts");
  const icon = join(root, "public/icon.svg");
  const write = async (heading: string) =>
    writeHome({ home: { heading, icon: "bread" }, loadIcon, root });
  await write("One");

  // A formatter changes quotes and spaces, and nobody's words.
  writeFileSync(file, readFileSync(file, "utf8").replaceAll('"', "'"));
  writeFileSync(icon, "<svg/>");
  expect(await write("Two")).toEqual({ kept: [], written: ["src/home.ts"] });
  expect(readFileSync(icon, "utf8")).toBe("<svg/>");

  writeFileSync(file, readFileSync(file, "utf8").replace("Two", "Mine"));
  expect(await write("Three")).toEqual({ kept: ["src/home.ts"], written: [] });
  expect(readFileSync(file, "utf8")).toContain("Mine");
});
