import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { processStart } from "./process-identity";
import { noteStart, stopStarted } from "./server";

const { platform } = process;

describe("stopStarted", () => {
  let root: string;
  let record: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vitnode-start-"));
    record = join(root, ".vitnode", "check", "start.json");
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it("has nothing to stop when the app is not running", async () => {
    expect(await stopStarted(root, platform)).toBeNull();
  });

  it("is noted until the server ends", () => {
    const forget = noteStart(root, 3000, platform);
    expect(existsSync(record)).toBe(true);
    forget();
    expect(existsSync(record)).toBe(false);
  });

  it("ends the process that was noted", async () => {
    noteStart(root, 3000, platform);
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e3)"]);
    await once(child, "spawn");
    const pid = child.pid ?? 0;
    writeFileSync(
      record,
      JSON.stringify({
        pid,
        port: 3000,
        processStart: processStart(pid, platform),
      }),
    );
    const ended = once(child, "exit");

    expect(await stopStarted(root, platform)).toMatchObject({
      pid,
      port: 3000,
    });
    expect((await ended)[1]).toBe("SIGTERM");
  });

  it("leaves another process with the same id alone", async () => {
    noteStart(root, 3000, platform);
    writeFileSync(
      record,
      JSON.stringify({ pid: process.pid, port: 3000, processStart: "0" }),
    );

    expect(await stopStarted(root, platform)).toBeNull();
  });
});
