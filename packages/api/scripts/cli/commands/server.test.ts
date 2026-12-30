import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";

it("previews setup without contacting a server", async () => {
  const runtime = createFakeRuntime();
  const args = ["server", "setup", "--host", "ops@demo", "--dry-run"];

  expect(await runCli(args, runtime)).toBe(0);
  expect(runtime.output()).toContain("ops@demo");
});

it.each(["-oProxyCommand=bad", "user@host;id", "ops@bad host"])(
  "rejects SSH options and shell syntax in %s",
  async host => {
    const runtime = createFakeRuntime();
    const args = ["server", "status", "--host", host, "--dry-run"];

    expect(await runCli(args, runtime)).not.toBe(0);
  },
);

it.skipIf(process.platform !== "linux")(
  "exercises the compiled SSH client and isolated host operations",
  () => {
    const script = join(import.meta.dirname, "test_server.py");

    execFileSync("python3", ["-IB", script, "-v"], {
      stdio: "inherit",
      timeout: 25_000,
    });
  },
  30_000,
);
