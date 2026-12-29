import { describe, expect, it } from "vitest";

import { checkRequirements } from "./compatibility";

describe("installed plugin requirements", () => {
  it.each([
    ["2.0.0-canary.21", "2.0.0-canary.21", "compatible"],
    ["2.0.0-rc.2", ">=2.0.0-canary.1 <3", "compatible"],
    ["2.0.0-rc.2", ">=2.0.0", "incompatible"],
    ["2.10.0", "<2.9.9", "incompatible"],
    ["2.1.0", "latest", "unknown"],
    ["dev", "^2", "unknown"],
  ])("compares %s against %s", (version, range, status) => {
    const id = "@vitnode/core";
    const versions = new Map([[id, version]]);

    expect(checkRequirements([{ id, range }], versions)[0]?.status).toBe(
      status,
    );
  });

  it("distinguishes missing from unknown and never assumes host support", () => {
    const checks = checkRequirements(
      [
        { id: "blog", range: "^1" },
        { id: "shop", range: "^2" },
      ],
      new Map([["blog", null]]),
    );

    expect(checks.map(check => check.status)).toEqual([
      "unknown",
      "unknown",
      "missing",
    ]);
  });
});
