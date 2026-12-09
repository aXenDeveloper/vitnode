import { describe, expect, it } from "vitest";

import { isSupportedNodeVersion } from "./node-version.js";

describe("isSupportedNodeVersion", () => {
  it.each(["22.22.0", "22.23.1", "24.15.0", "24.16.2", "26.0.0", "27.1.0"])(
    "accepts %s, a release tsdown, nitro and inquirer run on",
    version => {
      expect(isSupportedNodeVersion(version)).toBe(true);
    },
  );

  it.each([
    "20.19.0",
    "22.0.0",
    "22.12.0",
    "22.18.0",
    "22.21.1",
    "23.11.0",
    "24.11.0",
    "25.2.0",
  ])(
    "refuses %s, a release tsdown, nitro or inquirer does not support",
    version => {
      expect(isSupportedNodeVersion(version)).toBe(false);
    },
  );

  it("reads a version with the v prefix of process.version", () => {
    expect(isSupportedNodeVersion("v24.15.0")).toBe(true);
  });
});
