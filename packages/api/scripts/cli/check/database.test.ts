import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Env } from "../context";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";
import * as browsers from "./find-browser";
import * as schema from "./schema";

describe("vitnode check database selection", () => {
  const local = "postgresql://localhost/app";
  const other = "postgresql://user:other-secret@localhost/other";
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vitnode-check-db-"));
    writeFileSync(join(root, "package.json"), "{}");
    writeFileSync(join(root, "vite.config.ts"), "");
    mkdirSync(join(root, "src"));
    vi.spyOn(browsers, "findBrowsers").mockReturnValue([]);
    // Stop at the first possible migration, before any real server or database.
    vi.spyOn(schema, "prepareSchema").mockRejectedValue(
      new Error("schema reached"),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { force: true, recursive: true });
  });

  const check = async (
    env: Env,
    file: string,
    args: string[] = [],
    embedded = true,
  ) => {
    if (embedded) {
      writeFileSync(join(root, "src/vitnode.api.config.ts"), "");
      writeFileSync(join(root, "drizzle.config.ts"), "");
    }
    if (file) writeFileSync(join(root, ".env"), file);
    const runtime = createFakeRuntime({ cwd: root, env });
    const code = await runCli(["check", "/", ...args, "--plain"], runtime);
    return { code, raw: runtime.raw() };
  };

  it.each([
    { args: ["--no-try"] },
    { args: ["--allow-remote-database"] },
    { args: [] },
  ])(
    "rejects conflicting URLs before schema preparation with $args",
    async ({ args }) => {
      const { code, raw } = await check(
        { POSTGRES_URL: other },
        `POSTGRES_URL=${local}`,
        args,
      );
      expect(schema.prepareSchema).not.toHaveBeenCalled();
      expect(browsers.findBrowsers).not.toHaveBeenCalled();
      expect(code).toBe(1);
      expect(raw).toContain("database settings");
      expect(raw).not.toMatch(/other-secret|postgresql:|localhost/);
    },
  );

  it("rejects both ways to override a DATABASE_URL from .env", async () => {
    await check({ DATABASE_URL: other }, `DATABASE_URL=${local}`);
    await check(
      { POSTGRES_URL: other, DATABASE_URL: local },
      `DATABASE_URL=${local}`,
    );
    expect(schema.prepareSchema).not.toHaveBeenCalled();
  });

  it("does not let a shell-only database silently fall back at startup", async () => {
    await check({ POSTGRES_URL: other }, "");
    expect(schema.prepareSchema).not.toHaveBeenCalled();
  });

  it("uses POSTGRES_URL before DATABASE_URL", async () => {
    await check(
      { POSTGRES_URL: local, DATABASE_URL: other },
      `POSTGRES_URL=${local}`,
    );
    expect(schema.prepareSchema).toHaveBeenCalledOnce();
  });

  it("does not compare the web-only app's environment against a separate API", async () => {
    await check({ POSTGRES_URL: other }, `POSTGRES_URL=${local}`, [], false);
    expect(schema.prepareSchema).toHaveBeenCalledOnce();
  });
});
