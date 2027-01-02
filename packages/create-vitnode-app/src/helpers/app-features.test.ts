import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import {
  hasOnlyFeatures,
  hasOnlyPluginFeatures,
  isFeatureFile,
  withoutFeatures,
} from "./app-features.js";

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-features-"));
  mkdirSync(join(root, "src/features/repairs"), { recursive: true });
  writeFileSync(join(root, "src/features/repairs/server.ts"), "");
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

it("accepts features, and no other sources", () => {
  expect(hasOnlyFeatures(root)).toBe(true);
  writeFileSync(join(root, "src/index.ts"), "");
  expect(hasOnlyFeatures(root)).toBe(false);
  expect(hasOnlyFeatures(join(root, "src"))).toBe(false);
});

it("accepts features in plugins, and no other packages", () => {
  expect(hasOnlyPluginFeatures(root)).toBe(false);
  mkdirSync(join(root, "plugins/shop"), { recursive: true });
  writeFileSync(join(root, "plugins/shop/server.ts"), "");
  expect(hasOnlyPluginFeatures(root)).toBe(true);
  mkdirSync(join(root, "plugins/blog/src"), { recursive: true });
  expect(hasOnlyPluginFeatures(root)).toBe(false);
});

it("knows a feature's files", () => {
  expect(isFeatureFile("plugins/shop/server.ts")).toBe(true);
  expect(isFeatureFile("src/features/repairs/server.ts")).toBe(true);
  expect(isFeatureFile("src\\features\\repairs\\server.ts")).toBe(true);
  expect(isFeatureFile("src/index.ts")).toBe(false);
});

it.each(["src/features/repairs", "plugins/shop"])(
  "brings %s back, also after an error",
  async folder => {
    const file = join(root, folder, "server.ts");
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(file, "");

    expect(
      await withoutFeatures(root, async () =>
        Promise.resolve(existsSync(file)),
      ),
    ).toBe(false);
    expect(existsSync(file)).toBe(true);
    await expect(
      withoutFeatures(root, async () => Promise.reject(new Error("no disk"))),
    ).rejects.toThrow("no disk");
    expect(existsSync(file)).toBe(true);
  },
);
