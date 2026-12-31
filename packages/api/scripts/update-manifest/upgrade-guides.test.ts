import { describe, expect, it } from "vitest";

import type { UpgradeGuides } from "./upgrade-guides";

import { emptyUpdateManifest, mergeRelease } from "./merge";
import {
  findReviewGaps,
  mergeUpgradeGuides,
  parseUpgradeGuides,
  parseUpgradeGuidesSource,
  readPublishedGuides,
  serializeUpgradeGuides,
} from "./upgrade-guides";

const change = (id: string, rest: Record<string, unknown> = {}) => ({
  description: "What changed.",
  id,
  packages: ["@vitnode/core"],
  release: "2.1.0",
  steps: [{ text: "Do it.", when: "after" }],
  title: "A change",
  url: "https://vitnode.com/docs/guide",
  ...rest,
});

const catalog = (
  changes: Record<string, unknown>[],
  reviewed: { from: string; to: string }[] = [],
) => ({ changes, reviewed, schemaVersion: 1 });

const parsed = (value: unknown): UpgradeGuides => {
  const result = parseUpgradeGuides(value);
  if (!result.ok) throw new Error(result.error);

  return result.guides;
};

const released = (version: string, channel: "canary" | "stable" = "stable") =>
  mergeRelease(emptyUpdateManifest(), {
    channel,
    githubRelease: null,
    packages: [{ id: "@vitnode/core", version }],
  });

describe("parseUpgradeGuides", () => {
  it.each<[string, unknown, string]>([
    ["the same id twice", catalog([change("a"), change("a")]), "listed twice"],
    [
      "a cycle",
      catalog([
        change("a", { after: ["b"] }),
        change("b", { after: ["c"] }),
        change("c", { after: ["b"] }),
      ]),
      "b → c → b",
    ],
    [
      "an unknown dependency",
      catalog([change("a", { after: ["b"] })]),
      "isn't in the file",
    ],
    [
      "a dependency that ships later",
      catalog([
        change("a", { after: ["b"] }),
        change("b", { release: "2.2.0" }),
      ]),
      "ships in 2.2.0",
    ],
    [
      "source versions that already have it",
      catalog([change("a", { appliesFrom: ">=2.1.0" })]),
      "No version before 2.1.0",
    ],
    [
      "targets before it ships",
      catalog([change("a", { appliesTo: "<2.1.0-canary.1" })]),
      "nor a later one",
    ],
    [
      "a range that isn't one",
      catalog([change("a", { appliesFrom: "older" })]),
      "SemVer range",
    ],
    [
      "a release that isn't exact",
      catalog([change("a", { release: "^2.1.0" })]),
      "SemVer version",
    ],
    [
      "a link without https",
      catalog([change("a", { url: "http://vitnode.com" })]),
      "https://",
    ],
    [
      "terminal control characters",
      catalog([change("a", { title: "Hi\u001B[2J" })]),
      "plain text",
    ],
    [
      "a required change without instructions",
      catalog([change("a", { steps: [] })]),
      "say what to do",
    ],
    [
      "an optional change that alters data",
      catalog([change("a", { database: "data", optional: true })]),
      "can't be optional",
    ],
    [
      "a review that goes back",
      catalog([], [{ from: "2.1.0", to: "2.1.0" }]),
      "newer than",
    ],
    ["an unknown key", catalog([change("a", { script: "rm" })]), "script"],
  ])("refuses %s", (_, value, message) => {
    const result = parseUpgradeGuides(value);

    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect((result as { error: string }).error).toContain(message);
  });

  it("names a format it doesn't know instead of guessing", () => {
    expect(parseUpgradeGuides({ schemaVersion: 2 })).toMatchObject({
      ok: false,
      reason: "unsupported_schema",
    });
  });
});

describe("parseUpgradeGuidesSource", () => {
  it.each([
    ["an unknown codemod", { codemod: "nope" }, "doesn't have"],
    ["a foreign link", { url: "https://example.com/" }, "Expected a page"],
  ])("refuses %s", (_, rest, message) => {
    expect(() =>
      parseUpgradeGuidesSource(JSON.stringify(catalog([change("a", rest)])), [
        "known",
      ]),
    ).toThrow(message);
  });
});

describe("mergeUpgradeGuides", () => {
  const source = parsed(
    catalog(
      [change("now"), change("later", { release: "2.2.0" })],
      [
        { from: "2.0.0", to: "2.1.0" },
        { from: "2.1.0", to: "2.2.0" },
      ],
    ),
  );

  it("publishes released entries only and keeps those of other branches", () => {
    const published = parsed(
      catalog(
        [change("now", { title: "Old text" }), change("other")],
        [{ from: "1.9.0", to: "2.0.1" }],
      ),
    );
    const { guides, heldBack } = mergeUpgradeGuides(
      published,
      source,
      released("2.1.0"),
    );

    expect(guides.changes.map(({ id, title }) => [id, title])).toEqual([
      ["now", "A change"],
      ["other", "A change"],
    ]);
    expect(guides.reviewed).toHaveLength(2);
    expect(heldBack).toEqual(["later (2.2.0)", "review of 2.1.0 to 2.2.0"]);
  });

  it("doesn't take a canary for the release of a stable version", () => {
    expect(
      mergeUpgradeGuides(
        readPublishedGuides(null),
        source,
        released("2.3.0-canary.1", "canary"),
      ).guides.changes,
    ).toEqual([]);
  });

  it("writes the same bytes on a rerun", () => {
    const merge = (text: null | string) =>
      serializeUpgradeGuides(
        mergeUpgradeGuides(readPublishedGuides(text), source, released("2.2.0"))
          .guides,
      );
    const first = merge(null);

    expect(merge(first)).toBe(first);
  });

  it("never replaces a published file it can't read", () => {
    expect(() => readPublishedGuides("{}")).toThrow("invalid");
  });
});

describe("findReviewGaps", () => {
  it.each<[string, [string, string][], [string, string], [string, string][]]>([
    [
      "covers canaries up to the stable release",
      [
        ["2.0.0-canary.1", "2.0.0-canary.3"],
        ["2.0.0-canary.3", "2.0.0"],
      ],
      ["2.0.0-canary.2", "2.0.0"],
      [],
    ],
    [
      "finds a hole, and both ends",
      [
        ["2.1.0", "2.2.0"],
        ["2.3.0", "2.4.0"],
      ],
      ["2.0.0", "2.5.0"],
      [
        ["2.0.0", "2.1.0"],
        ["2.2.0", "2.3.0"],
        ["2.4.0", "2.5.0"],
      ],
    ],
    [
      "uses overlapping and longer spans",
      [
        ["2.0.0", "2.3.0"],
        ["2.1.0", "2.2.0"],
      ],
      ["2.0.5", "2.2.5"],
      [],
    ],
    [
      "reports everything without a review",
      [],
      ["2.0.0", "2.1.0"],
      [["2.0.0", "2.1.0"]],
    ],
  ])("%s", (_, spans, [from, to], gaps) => {
    expect(
      findReviewGaps(
        { reviewed: spans.map(([start, end]) => ({ from: start, to: end })) },
        from,
        to,
      ),
    ).toEqual(gaps.map(([start, end]) => ({ from: start, to: end })));
  });
});
