import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withDeclarationSlot } from "./declaration-slots";
import { declarationWatchTargets, isDeclarationInput } from "./declarations";

let root: string;
let api: string;
let plugin: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-emit-"));
  writeFileSync(join(root, "package.json"), '{"workspaces":["packages/*"]}');
  api = join(root, "packages", "api");
  plugin = join(root, "packages", "plugin");
  for (const dir of [api, plugin]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), "{}");
  }
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { force: true, recursive: true });
});

describe("declaration watcher", () => {
  it("ignores foreign build output except declarations and files read by the compiler", () => {
    const dist = join(api, "dist");
    const targets = declarationWatchTargets(plugin, [
      join(dist, "src", "types.d.ts"),
      join(dist, "src", "messages.json"),
      join(plugin, "dist", "src", "index.d.ts"),
      join(plugin, "global.d.ts"),
    ]);
    expect(targets.has(join(plugin, "dist"))).toBe(false);
    const foreign = targets.get(dist);
    const local = targets.get(plugin);
    if (!foreign || !local) throw new Error("Missing watch target");

    for (const file of [
      "types.js",
      "types.d.ts.map",
      "types.js.map",
      "unrelated.json",
    ]) {
      expect(isDeclarationInput(foreign, join("src", file))).toBe(false);
    }
    for (const file of [
      "types.d.ts",
      "new.d.cts",
      "new.d.mts",
      "messages.json",
    ]) {
      expect(isDeclarationInput(foreign, join("src", file))).toBe(true);
    }
    expect(isDeclarationInput(foreign, null)).toBe(true);
    expect(isDeclarationInput(local, "global.d.ts")).toBe(true);
    expect(isDeclarationInput(local, "tsconfig.build.json")).toBe(true);
    expect(isDeclarationInput(local, "README.md")).toBe(false);
  });

  it("limits simultaneous emitters in sibling packages and releases a failed job", async () => {
    vi.useFakeTimers();
    const owner = Promise.withResolvers<undefined>();
    const next = vi.fn(async () => Promise.resolve());
    const first = withDeclarationSlot(
      api,
      () => false,
      async () => owner.promise,
      1,
    );
    const second = withDeclarationSlot(plugin, () => false, next, 1);

    expect(next).not.toHaveBeenCalled();
    owner.reject(new Error("broken compile"));
    await expect(first).rejects.toThrow("broken compile");
    await vi.runAllTimersAsync();
    await second;
    expect(next).toHaveBeenCalledOnce();
  });

  it("does not start a waiting compiler after its watcher closes", async () => {
    vi.useFakeTimers();
    const owner = Promise.withResolvers<undefined>();
    const compile = vi.fn(async () => Promise.resolve());
    let closed = false;
    const first = withDeclarationSlot(
      api,
      () => false,
      async () => owner.promise,
      1,
    );
    const second = withDeclarationSlot(plugin, () => closed, compile, 1);
    closed = true;
    owner.resolve(undefined);
    await first;
    await vi.runAllTimersAsync();
    await second;
    expect(compile).not.toHaveBeenCalled();
  });
});
