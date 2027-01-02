import { mkdtempSync, rmSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { canCheck, checkSite } from "./run-check.js";

const site = {
  databaseUrl: "postgresql://localhost/db",
  deploy: "node",
  install: true,
  isFilled: true,
  isInteractive: false,
  mode: "singleApp",
} as const;

describe("canCheck", () => {
  it("checks a filled site nobody watches, also on Bun", () => {
    expect(canCheck(site)).toBe(true);
    expect(canCheck({ ...site, check: true, deploy: "bun" })).toBe(true);
  });

  it.each([
    ["--no-check", { check: false }],
    ["a terminal", { isInteractive: true }],
    ["no content", { isFilled: false }],
    ["no packages", { install: false }],
    ["no database", { databaseUrl: undefined }],
    ["a Worker", { deploy: "cloudflare" }],
    ["two apps", { mode: "apiMonorepo" }],
  ] as const)("leaves it out with %s", (_, options) => {
    expect(canCheck({ ...site, ...options })).toBe(false);
  });
});

describe("checkSite", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vitnode-run-check-"));
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it("runs the app's own CLI on the app's port", async () => {
    const api = join(root, "node_modules/@vitnode/api");
    const cwd = join(root, "apps/web");
    await mkdir(api, { recursive: true });
    await mkdir(cwd, { recursive: true });
    await writeFile(join(api, "package.json"), "{}");
    await writeFile(
      join(api, "cli.mjs"),
      "console.log(process.argv.slice(2).join(' '))",
    );

    const ran = { ok: true, output: "check --port 4000\n" };
    expect(await checkSite({ cwd, port: 4000, root })).toEqual(ran);

    await mkdir(join(cwd, ".vitnode/check"), { recursive: true });
    await writeFile(join(cwd, ".vitnode/check/pages.png"), "");
    expect(await checkSite({ cwd, port: 4000, root })).toEqual({
      ...ran,
      picture: "apps/web/.vitnode/check/pages.png",
    });
  });

  it("says when there is nothing to run", async () => {
    expect((await checkSite({ cwd: root, root })).ok).toBe(false);
  });
});
