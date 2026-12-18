import type { ChildProcess } from "node:child_process";

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { RunProcessOptions } from "../project/processes";

import {
  declarationsStagingDir,
  watchDeclarations,
} from "../builder/declarations";
import { runDevCommand } from "../commands/dev";
import { ProcessGroup } from "../project/processes";
import { createTestContext } from "../testing";

const packageRoot = join(import.meta.dirname, "..", "..", "..");
const template = join(
  packageRoot,
  "..",
  "create-vitnode-app",
  "copy-of-vitnode-plugin",
  "root",
);

let root: string;

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const read = (path: string) =>
  existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-package-watch-"));
  symlinkSync(
    join(packageRoot, "node_modules"),
    join(root, "node_modules"),
    "junction",
  );
  cpSync(join(template, "tsconfig.json"), join(root, "tsconfig.json"));
  cpSync(
    join(template, "tsconfig.build.json"),
    join(root, "tsconfig.build.json"),
  );
  write(
    "package.json",
    JSON.stringify({
      exports: { "./*": "./dist/src/*.js" },
      name: "@acme/watched",
      type: "module",
    }),
  );
  write("src/index.ts", 'export const version = "one";\n');
  write("src/locales/en.json", '{ "hello": "Hi" }\n');
});

afterEach(() => {
  // The staging folder lives in the node_modules this fixture borrows.
  rmSync(declarationsStagingDir(root), { force: true, recursive: true });
  rmSync(root, { force: true, recursive: true });
});

/** Resolves once `check` passes, failing the test after `timeout`. */
const until = async (check: () => boolean, timeout = 30_000) => {
  const deadline = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("condition never became true");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

/** The real process group, remembering the process ids it started. */
class RecordingGroup extends ProcessGroup {
  readonly pids: (number | undefined)[] = [];
  sourcemaps = true;

  override spawn(options: RunProcessOptions): ChildProcess {
    const child = super.spawn({
      ...options,
      capture: true,
      env: {
        ...(options.env ?? process.env),
        VITNODE_DEV_SOURCEMAPS: this.sourcemaps ? "1" : "0",
      },
    });
    this.pids.push(child.pid);

    return child;
  }
}

const isRunning = (pid: number | undefined) => {
  if (pid === undefined) return false;
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};

const writeLinkedPlugin = () => {
  write("linked/package.json", '{"name":"@acme/linked"}');
  write(
    "linked/dist/version.d.ts",
    'export interface Linked { version: "first" }\n',
  );
  write(
    "src/index.ts",
    'import type { Linked } from "../linked/dist/version";\nexport const current = (value: Linked) => value.version;\n',
  );
};

const updateDependency = () =>
  write(
    "linked/dist/version.d.ts",
    'export interface Linked { version: "second" }\n',
  );

describe("vitnode dev in a plugin package", () => {
  it("observes dependency edits made as soon as declarations are published", async () => {
    writeLinkedPlugin();
    let first = true;
    const watcher = watchDeclarations({
      emit: true,
      print: type => {
        if (type !== "info" || !first) return;
        first = false;
        updateDependency();
      },
      root,
    });
    try {
      await until(() => read("dist/src/index.d.ts").includes('"second"'));
    } finally {
      await watcher.close();
    }
  }, 60_000);

  it("updates inferred types after a dependency changes with type checking and JS maps disabled", async () => {
    const group = new RecordingGroup();
    group.sourcemaps = false;
    const { context, runtime } = createTestContext({ cwd: root });
    writeLinkedPlugin();
    const running = runDevCommand(context, { typecheck: false }, { group });

    try {
      await until(() => read("dist/src/index.d.ts").includes('"first"'));
      expect(read("dist/src/index.js")).toContain("current");
      expect(read("dist/src/index.js")).not.toContain("sourceMappingURL");
      expect(existsSync(join(root, "dist/src/index.js.map"))).toBe(false);
      updateDependency();
      await until(() => read("dist/src/index.d.ts").includes('"second"'));
    } finally {
      runtime.signals.emit("SIGINT");
      await running;
    }

    expect(group.pids).toHaveLength(1);
    expect(group.pids.filter(isRunning)).toEqual([]);
  }, 90_000);

  it("builds from an empty dist, follows every change, recovers from errors and leaves no process behind", async () => {
    const group = new RecordingGroup();
    const { context, runtime } = createTestContext({ cwd: root });

    const running = runDevCommand(context, {}, { group });

    // The first build, JavaScript and declarations, into a dist that did not exist.
    await until(() => read("dist/src/index.js").includes("one"));
    await until(() => read("dist/src/index.d.ts").includes("version"));
    expect(read("dist/src/locales/en.json")).toBe('{ "hello": "Hi" }\n');
    // Development output is readable and points back at the source.
    expect(read("dist/src/index.js")).toContain(
      "sourceMappingURL=index.js.map",
    );

    write("src/index.ts", 'export const version = "two";\n');
    await until(() => read("dist/src/index.js").includes("two"));

    write("src/added.ts", "export const added = true;\n");
    await until(() => read("dist/src/added.js").includes("added"));

    rmSync(join(root, "src/added.ts"));
    await until(() => !existsSync(join(root, "dist/src/added.js")));

    write("src/locales/en.json", '{ "hello": "Hello" }\n');
    await until(() => read("dist/src/locales/en.json").includes("Hello"));

    // A broken save is reported and leaves the last good output in place; the
    // next good one is built as usual.
    write("src/index.ts", "export const version = ;\n");
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(read("dist/src/index.js")).toContain("two");
    write("src/index.ts", 'export const version = "three";\n');
    await until(() => read("dist/src/index.js").includes("three"));

    runtime.signals.emit("SIGINT");

    expect(await running).toBe(0);
    expect(group.pids).toHaveLength(2);
    expect(group.pids.filter(isRunning)).toEqual([]);
  }, 180_000);
});
