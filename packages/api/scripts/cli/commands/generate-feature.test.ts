import { createJiti } from "jiti";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { resolveFeature } from "@/features/define";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";

let root: string;
const generate = async (...argv: string[]) => {
  const runtime = createFakeRuntime({ cwd: root });
  const code = await runCli(["g", "feature", ...argv, "--plain"], runtime);

  return { code, errors: runtime.errors(), output: runtime.output() };
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-feature-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src", "vitnode.api.config.ts"), "");
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

it("writes a declaration that works as it is, and the command to run next", async () => {
  const { code, output } = await generate("site-notes");

  expect(code).toBe(0);
  expect(output).toContain("vitnode db:prepare");
  expect(existsSync(join(root, "src/features/site-notes/page.tsx"))).toBe(true);

  const jiti = createJiti(import.meta.url, {
    alias: {
      "@vitnode/api/feature": join(import.meta.dirname, "../../../src/feature"),
      "@": join(import.meta.dirname, "../../../src"),
    },
  });
  const feature = resolveFeature(
    "site-notes",
    await jiti.import(join(root, "src/features/site-notes/server.ts"), {
      default: true,
    }),
  );
  expect(feature.title).toBe("Site notes");
});

it("writes one to reuse on other sites into plugins", async () => {
  const { output } = await generate("shop", "--plugin");

  expect(output).toContain("plugins/shop");
  expect(existsSync(join(root, "plugins/shop/server.ts"))).toBe(true);
});

it("never overwrites a feature", async () => {
  await generate("notes");
  const { code, errors } = await generate("notes");

  expect(code).not.toBe(0);
  expect(errors).toContain("src/features/notes already exists");
});

it("says where to run it when the folder is no app", async () => {
  await rm(join(root, "src", "vitnode.api.config.ts"));
  const { code, errors } = await generate("notes");

  expect(code).not.toBe(0);
  expect(errors).toContain("src/vitnode.api.config.ts");
  expect(existsSync(join(root, "src", "features"))).toBe(false);
});
