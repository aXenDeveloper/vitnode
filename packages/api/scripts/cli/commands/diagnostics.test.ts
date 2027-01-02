import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";
import { summarizeDiagnostics } from "./diagnostics";

describe("vitnode diagnostics", () => {
  it("counts duplicate TS errors before limiting distinct groups", () => {
    const first = "src/page.tsx(3,5): error TS2322: Type mismatch";
    const source = [first, "  details", first, "error TS5058: Bad path"];
    expect(summarizeDiagnostics(source.join("\r\n"), 1)).toEqual({
      lines: [`x2 ${first}`],
      omitted: 1,
      total: 3,
    });
    expect(summarizeDiagnostics("", 5).total).toBe(0);
  });

  it("keeps suite failures and discards console logs and stacks", () => {
    const source = JSON.stringify({
      success: false,
      testResults: [
        {
          assertionResults: [
            { status: "passed", title: "hidden" },
            {
              failureMessages: ["Missing title\n  at private.ts:90"],
              fullName: "editor saves",
              status: "failed",
            },
          ],
          name: "editor.test.ts",
          status: "failed",
        },
        {
          assertionResults: [],
          message: "Failed import",
          name: "app.test.ts",
          status: "failed",
        },
      ],
    });

    expect(summarizeDiagnostics(source, 10).lines).toEqual([
      "editor.test.ts | editor saves | Missing title",
      "app.test.ts | Failed import",
    ]);
  });

  it("distinguishes an unsuccessful runner from an empty success", () => {
    const report = (success: boolean) =>
      JSON.stringify({ success, testResults: [] });
    expect(summarizeDiagnostics(report(true), 5).total).toBe(0);
    expect(summarizeDiagnostics(report(false), 5).total).toBe(1);
    expect(() => summarizeDiagnostics("unexpected output", 5)).toThrow();
    expect(() => summarizeDiagnostics("{", 5)).toThrow();
    expect(() => summarizeDiagnostics("{}", 5)).toThrow();
  });

  it("returns separate exit codes for failures and invalid input", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "vitnode-log-"));
    try {
      writeFileSync(join(cwd, "log"), "error TS5058: Bad path");
      const runtime = createFakeRuntime({ cwd });
      const args = ["diagnostics", "log", "--plain"];
      expect(await runCli(args, runtime)).toBe(1);
      expect(runtime.output()).toContain("TS5058");
      const invalid = createFakeRuntime({ cwd });
      expect(await runCli([...args, "--limit", "0"], invalid)).toBe(2);
      writeFileSync(join(cwd, "log"), "");
      expect(await runCli(args, createFakeRuntime({ cwd }))).toBe(0);
    } finally {
      rmSync(cwd, { force: true, recursive: true });
    }
  });
});
