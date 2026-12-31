import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runBuildCommand } from "../commands/build";
import { detectProject } from "../project/project";
import { resolveServerEntry } from "../start/server-entry";
import { createTestContext } from "../testing";

const packageRoot = join(import.meta.dirname, "..", "..", "..");

let root: string;

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const exists = (path: string) => existsSync(join(root, path));

const run = (file: string) =>
  execFileSync(process.execPath, [file], { cwd: root, encoding: "utf8" });

/**
 * A standalone API app with the things a server reads that are not its entry
 * module: a JSON file it both imports and reads by path, a text file it only
 * reads, and a script of its own that something else starts.
 */
const createApi = () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "vitnode-api-build-")));
  symlinkSync(
    join(packageRoot, "node_modules"),
    join(root, "node_modules"),
    "junction",
  );
  write(
    "package.json",
    JSON.stringify({ name: "fixture-api", type: "module" }),
  );
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        incremental: false,
        module: "NodeNext",
        outDir: "./dist",
        paths: { "@/*": ["./src/*"] },
        rootDir: "./src",
        target: "ESNext",
        types: ["node"],
      },
      extends: "@vitnode/config/tsconfig",
      include: ["src"],
    }),
  );
  write("src/vitnode.api.config.ts", "export const vitNodeApiConfig = {};\n");
  write("src/data.json", '{ "greeting": "Hi" }\n');
  write("src/assets/template.txt", "template\n");
  write("src/lib/label.ts", 'export const label = "api";\n');
  write(
    "src/index.ts",
    [
      'import { readFileSync } from "node:fs";',
      "",
      'import { label } from "@/lib/label.js";',
      "",
      'import data from "./data.json" with { type: "json" };',
      "",
      "const read = JSON.parse(",
      '  readFileSync(new URL("./data.json", import.meta.url), "utf8"),',
      ") as { greeting: string };",
      "const template = readFileSync(",
      '  new URL("./assets/template.txt", import.meta.url),',
      '  "utf8",',
      ").trim();",
      "",
      "console.log(`${label}:${data.greeting}:${read.greeting}:${template}`);",
      "",
    ].join("\n"),
  );
  write(
    "src/job.mts",
    'import { label } from "./lib/label.js";\n\nconsole.log(`job for ${label}`);\n',
  );
  write("src/lib/label.test.ts", "export const notShipped = true;\n");
};

describe("vitnode build in a standalone API app", () => {
  let result: { code: number; output: string };

  beforeAll(async () => {
    createApi();
    const { context, runtime } = createTestContext({ cwd: root });
    const code = await runBuildCommand(context, {}, { now: () => 0 });
    result = { code, output: runtime.output() };
  }, 120_000);

  afterAll(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it("compiles with tsdown, checks types, and the entry vitnode start runs works", () => {
    expect(result.code).toBe(0);
    expect(result.output).toContain("✓ Compiling sources");
    expect(result.output).toContain("✓ Checking types");

    // What `vitnode start` runs, with the alias resolved, the JSON imported
    // and both files read relative to the compiled module.
    const { entry } = resolveServerEntry(detectProject(root));
    expect(entry).toBe(join(root, "dist", "index.js"));
    expect(run(entry).trim()).toBe("api:Hi:Hi:template");
  });

  it("ships files that are not code under their own names", () => {
    expect(exists("dist/data.json")).toBe(true);
    expect(exists("dist/assets/template.txt")).toBe(true);
    // Not turned into a module of the bundler's.
    expect(exists("dist/data.json.js")).toBe(false);
  });

  it("compiles a script nothing imports, naming the output of an .mts file .mjs", () => {
    expect(run(join(root, "dist", "job.mjs")).trim()).toBe("job for api");
    expect(exists("dist/lib/label.test.js")).toBe(false);
  });
});
