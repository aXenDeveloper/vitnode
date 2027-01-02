import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { FakeRuntimeOptions } from "../testing";
import type { ResultEnvelope } from "./result";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";
import { captureProcessOutput } from "../ui/capture-output";

let root: string;

const write = (path: string, content: unknown) => {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    typeof content === "string" ? content : JSON.stringify(content),
  );
};

const run = async (argv: string[], options: FakeRuntimeOptions = {}) => {
  const runtime = {
    ...createFakeRuntime({ cwd: root, ...options }),
    captureOutput: captureProcessOutput,
  };
  const code = await runCli(argv, runtime);
  const output = runtime.output();

  return {
    code,
    envelope: (output.startsWith("{")
      ? JSON.parse(output)
      : null) as ResultEnvelope | null,
    errors: runtime.errors(),
    output,
    raw: runtime.raw(),
  };
};

/** A built plugin whose module prints and holds a secret while it loads. */
const plugin = (definition: string) => {
  write("package.json", {
    dependencies: { "@vitnode/core": "*" },
    exports: { "./*": "./dist/src/*.js" },
    name: "@acme/notes",
    type: "module",
    version: "1.0.0",
  });
  write("src/config.tsx", "");
  write(
    "src/config.api.ts",
    "export type VitNodeApiPlugin = unknown;\nexport const notesApiPlugin = () => buildApiPlugin({ modules: [] });\n",
  );
  write("types/api-registry.gen.d.ts", "");
  write(
    "dist/src/config.js",
    'console.log("\\u001b[31mnoise from a config\\u001b[0m");\nexport const notes = () => ({ pluginId: "@acme/notes" });\n',
  );
  write(
    "dist/src/config.api.js",
    `process.stdout.write("noise from a plugin");\nexport const notesApi = () => (${definition});\n`,
  );
};

const UNGUARDED =
  '{ pluginId: "@acme/notes", modules: [{ name: "admin", routes: [{ route: { method: "get", path: "/x" } }] }] }';

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "vitnode-json-")));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("--json", () => {
  it("still prints a result when the workspace cannot be read", async () => {
    write("package.json", {
      dependencies: { "@vitnode/api": "*" },
      name: "acme",
    });
    write("pnpm-workspace.yaml/readme", "a folder where a file belongs");

    const { code, envelope } = await run(["context", "--json"]);

    expect(code).toBe(1);
    expect(envelope?.ok).toBe(false);
    expect(envelope?.errors).toHaveLength(1);
  });

  it("prints one object and a newline, whatever else the process prints", async () => {
    plugin('{ pluginId: "@acme/notes", modules: [] }');
    const before = readdirSync(root, { recursive: true });

    const { code, envelope, errors, output } = await run(["doctor", "--json"], {
      interactive: true,
    });

    expect(code).toBe(0);
    expect(output.endsWith("}\n")).toBe(true);
    expect(output).not.toContain("noise");
    expect(errors).toBe("");
    expect(Object.keys(envelope ?? {})).toEqual([
      "schemaVersion",
      "command",
      "ok",
      "data",
      "warnings",
      "errors",
    ]);
    expect(envelope).toMatchObject({
      command: "doctor",
      errors: [],
      ok: true,
      schemaVersion: 1,
    });
    expect(readdirSync(root, { recursive: true })).toEqual(before);
  });

  it("keeps the partial result when --strict fails", async () => {
    plugin(UNGUARDED);

    const loose = await run(["doctor", "--json"]);
    const strict = await run(["doctor", "--strict", "--json"]);

    expect(loose).toMatchObject({ code: 0, envelope: { ok: true } });
    expect(strict).toMatchObject({
      code: 1,
      envelope: {
        data: {
          plugins: [{ id: "@acme/notes", path: "." }],
          strict: true,
          summary: { failed: 0, warning: 1 },
        },
        errors: [{ code: "doctor.failed" }],
        ok: false,
        warnings: [
          {
            code: "doctor.staff_permissions",
            details: [expect.stringContaining("GET /@acme/notes/admin/x")],
            plugin: "@acme/notes",
          },
        ],
      },
    });
  });

  it("reports routes with their module and permissions, and a failed load", async () => {
    plugin(UNGUARDED);
    expect((await run(["inspect", "routes", "--json"])).envelope).toMatchObject(
      {
        command: "inspect.routes",
        data: {
          plugins: [
            {
              routes: [
                {
                  method: "GET",
                  module: "admin",
                  path: "/admin/x",
                  staffPermissions: { admin: null, moderator: null },
                },
              ],
              status: "loaded",
            },
          ],
        },
      },
    );

    rmSync(join(root, "dist/src/config.api.js"));
    expect(await run(["inspect", "routes", "--json"])).toMatchObject({
      code: 1,
      envelope: {
        errors: [{ code: "inspect.load_failed", plugin: "@acme/notes" }],
        ok: false,
      },
    });
  });

  it.each([
    [["doctor", "--strct", "--json"], "doctor", "usage.unknown_option"],
    [["dev", "--json"], "dev", "usage.json_unsupported"],
    [
      ["db", "migrate", "--yes", "--json"],
      "db.migrate",
      "usage.json_unsupported",
    ],
    [["dploy", "--json"], null, "usage.unknown_command"],
    [["inspect", "--json"], null, "usage.unknown_option"],
    [["--json"], null, "usage.unknown_option"],
  ])("answers %j in JSON with exit code 2", async (argv, command, code) => {
    const result = await run(argv);

    expect(result.code).toBe(2);
    expect(result.envelope).toMatchObject({
      command,
      data: null,
      errors: [{ code, nextStep: expect.any(String) }],
      ok: false,
    });
    expect(result.errors).toBe("");
  });

  it("wins over --plain, loses to --help and --version", async () => {
    plugin('{ pluginId: "@acme/notes", modules: [] }');

    expect((await run(["context", "--json", "--plain"])).envelope).toEqual(
      (await run(["context", "--json"])).envelope,
    );
    expect((await run(["doctor", "--json", "--help"])).output).toContain(
      "Usage: vitnode doctor",
    );
    expect((await run(["--version", "--json"])).output.trim()).toBe(
      "1.2.3-test",
    );
  });

  it("puts sanitized diagnostics on stderr under --verbose only", async () => {
    plugin(
      '(() => { throw new Error("connect postgres://ada:pw@db.internal/x"); })()',
    );
    const env = { API_TOKEN: "tok-123456789", HOME: root };

    const quiet = await run(["doctor", "--json"], { env });
    const verbose = await run(["doctor", "--json", "--verbose"], { env });

    expect(quiet.errors).toBe("");
    expect(quiet.envelope).toMatchObject({
      errors: [{ code: "doctor.api_definition" }, { code: "doctor.failed" }],
      ok: false,
    });
    expect(verbose.envelope).toEqual(quiet.envelope);
    for (const text of [quiet.raw, verbose.raw]) {
      expect(text).not.toMatch(/ada:pw|db\.internal|tok-123/);
      expect(text).not.toContain(root);
    }
  });

  it("answers outside a project with a code and a next step", async () => {
    expect(await run(["context", "--json"], { cwd: "/" })).toMatchObject({
      code: 1,
      envelope: {
        command: "context",
        data: null,
        errors: [{ code: "project.not_found", nextStep: expect.any(String) }],
      },
    });
  });
});
