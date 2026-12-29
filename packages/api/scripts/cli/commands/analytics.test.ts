import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { UserError } from "../errors";
import { createTestContext } from "../testing";
import { runAnalyticsRebuildCommand } from "./analytics";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-analytics-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "api" }));
  writeFileSync(join(root, "drizzle.config.ts"), "export default {};\n");
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

it("rebuilds the range, reports progress and closes the database", async () => {
  const { context, runtime } = createTestContext({ cwd: root });
  const close = vi.fn(async () => Promise.resolve());
  const ranges: unknown[] = [];

  const code = await runAnalyticsRebuildCommand(
    context,
    { from: "2026-10-01", to: "2026-10-31" },
    {
      open: async () =>
        Promise.resolve({
          close,
          rebuild: async ({ from, onProgress, to }) => {
            ranges.push([from, to]);
            onProgress({ built: 30, total: 60 });

            return Promise.resolve({ built: 60 });
          },
        }),
    },
  );

  expect(code).toBe(0);
  expect(ranges).toEqual([["2026-10-01", "2026-10-31"]]);
  expect(runtime.output()).toContain("30 of 60 days");
  expect(runtime.output()).toContain("Rebuilt 60 days.");
  expect(close).toHaveBeenCalledOnce();
});

it.each([
  { from: "yesterday" },
  { to: "2026-02-30" },
  { from: "2026-10-31", to: "2026-10-01" },
])("refuses $from..$to before it connects", async options => {
  const { context } = createTestContext({ cwd: root });
  const open = vi.fn();

  await expect(
    runAnalyticsRebuildCommand(context, options, { open }),
  ).rejects.toBeInstanceOf(UserError);
  expect(open).not.toHaveBeenCalled();
});
