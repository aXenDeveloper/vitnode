import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { importOutsidePackage } from "./feature-packages";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "vitnode-package-"));
  mkdirSync(join(dir, "lib"));
});

afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

it.each([
  ['import { a } from "@/lib/a";', "@/lib/a"],
  ['export * from "../../src/a";', "../../src/a"],
  ['const a = await import("../../a");', "../../a"],
])("finds %s, which leaves the package", (source, specifier) => {
  writeFileSync(join(dir, "lib", "prices.ts"), source);

  expect(importOutsidePackage(dir)).toEqual({
    file: "lib/prices.ts",
    specifier,
  });
});

it.each([
  'import { a } from "../limits";',
  'import { a } from "@vitnode/api/feature";',
  '// import { a } from "@/lib/a";',
])("accepts %s", source => {
  writeFileSync(join(dir, "lib", "prices.ts"), source);

  expect(importOutsidePackage(dir)).toBeUndefined();
});
