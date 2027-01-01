import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { accepts, rangeFor } from "./ranges";
import { parsePackument, registryFor } from "./sources";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-registry-"));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("registryFor", () => {
  it.each([
    ["", "https://registry.npmjs.org/"],
    ["registry=https://npm.acme.test", "https://npm.acme.test/"],
    [
      "registry=https://npm.acme.test\n@vitnode:registry=https://scope.acme.test/",
      "https://scope.acme.test/",
    ],
    // An address with a password must not be asked.
    [
      "registry=https://user:secret@npm.acme.test/",
      "https://registry.npmjs.org/",
    ],
    ["registry=file:///etc/passwd", "https://registry.npmjs.org/"],
  ])("reads %j", (npmrc, expected) => {
    writeFileSync(join(root, ".npmrc"), npmrc);

    expect(registryFor("@vitnode/api", root, {})).toBe(expected);
  });
});

describe("parsePackument", () => {
  it("reads versions with missing or odd fields", () => {
    expect(
      parsePackument({
        versions: {
          "1.0.0": {},
          "1.1.0": {
            deprecated: "Use 2",
            engines: ["node"],
            peerDependencies: { react: "^19" },
            peerDependenciesMeta: { react: { optional: true } },
          },
        },
      }),
    ).toEqual({
      status: "ok",
      versions: {
        "1.0.0": {
          dependencies: {},
          deprecated: false,
          engines: {},
          optionalPeers: [],
          peerDependencies: {},
        },
        "1.1.0": {
          dependencies: {},
          deprecated: true,
          engines: {},
          optionalPeers: ["react"],
          peerDependencies: { react: "^19" },
        },
      },
    });
  });

  it("fails on anything else", () => {
    expect(parsePackument({ error: "nope" }).status).toBe("failed");
  });
});

describe("rangeFor", () => {
  const published = ["2.0.0", "2.1.0", "2.2.0"];

  it.each([
    ["^2.0.0", "2.2.0", "^2.2.0"],
    // `^2.1.0` would install 2.2.0, which nobody reviewed.
    ["^2.0.0", "2.1.0", "2.1.0"],
    ["~2.0.0", "2.1.0", "~2.1.0"],
    ["2.0.0", "2.2.0", "2.2.0"],
    [">=2 <3", "2.2.0", "2.2.0"],
  ])("moves %s to %s as %s", (range, target, expected) => {
    expect(rangeFor(range, target, published)).toBe(expected);
  });

  it("compares prereleases with the ranges plugins declare", () => {
    expect(accepts("^2.0.0-canary.1", "2.0.0-canary.4")).toBe(true);
    expect(accepts("2.0.0-canary.1", "2.0.0-canary.4")).toBe(false);
  });
});
