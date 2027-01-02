import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { findStartingAuthors } from "./starting-authors";

let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-authors-"));
});
afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

const write = (folder: string, source: string) => {
  mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, folder, "server.ts"), source);
};

it("names who wrote the starting rows, wherever the features are", async () => {
  write(
    "src/features/recipes",
    `export default { tables: {
      recipes: { columns: {}, create: { by: "member" }, seed: [{ by: "Maya" }, {}] },
      comments: { columns: {}, seed: [{ by: "Leo" }, { by: "Maya" }] },
      quotes: { columns: { by: {} }, seed: [{ by: "Seneca" }] },
    } };`,
  );
  write(
    ".vitnode/features/ideas",
    `export default { tables: { ideas: { seed: [{ by: "Priya" }] } } };`,
  );
  write(
    "plugins/shop",
    `export default { tables: { products: { seed: [{ by: "Nora" }] } } };`,
  );
  write("src/features/broken", "export default {");

  expect((await findStartingAuthors(root)).toSorted()).toEqual([
    "Leo",
    "Maya",
    "Nora",
    "Priya",
  ]);
});

it("finds nobody in an app without features", async () => {
  expect(await findStartingAuthors(root)).toEqual([]);
});
