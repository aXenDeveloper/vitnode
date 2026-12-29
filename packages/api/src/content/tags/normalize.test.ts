import { describe, expect, it } from "vitest";

import {
  contentTagKey,
  contentTagLabelIssue,
  contentTagSlug,
  contentTagSlugCandidate,
  normalizeContentTagLabel,
  parseContentTagSlugs,
} from "./normalize";
import { zodContentTagIds } from "./schema";

describe("tag labels and keys", () => {
  it.each([
    ["PostgreSQL", "postgresql"],
    ["  postgresql  ", "postgresql"],
    ["ＰｏｓｔｇｒｅＳＱＬ", "postgresql"],
    ["Cold   brew", "cold brew"],
  ])("%j shares the key of its variants", (label, key) => {
    expect(contentTagKey(label)).toBe(key);
  });

  it("keeps meaningful punctuation apart", () => {
    const keys = ["C", "C++", "C#", ".NET", "NET"].map(contentTagKey);

    expect(new Set(keys).size).toBe(5);
  });

  it("trims and collapses whitespace but keeps case for display", () => {
    expect(normalizeContentTagLabel("  Latte \n art ")).toBe("Latte art");
  });

  it.each([
    ["", "too_short"],
    ["   ", "too_short"],
    ["x".repeat(41), "too_long"],
    ["x".repeat(40), null],
  ])("label %j is %s", (label, issue) => {
    expect(contentTagLabelIssue(label)).toBe(issue);
  });
});

describe("contentTagSlug", () => {
  it.each([
    ["C++", "c-plus-plus"],
    ["C#", "c-sharp"],
    [".NET", "dot-net"],
    ["Beans & roasting", "beans-and-roasting"],
    ["Café reviews", "cafe-reviews"],
    ["Node.js", "node-js"],
    ["???", "tag"],
  ])("%j becomes %j", (label, slug) => {
    expect(contentTagSlug(label)).toBe(slug);
  });

  it("numbers collisions deterministically", () => {
    expect(
      [1, 2, 3].map(attempt => contentTagSlugCandidate("c-plus-plus", attempt)),
    ).toEqual(["c-plus-plus", "c-plus-plus-2", "c-plus-plus-3"]);
  });
});

describe("parseContentTagSlugs", () => {
  it("lowercases, deduplicates and keeps the order", () => {
    expect(parseContentTagSlugs("PostgreSQL, performance,postgresql")).toEqual({
      invalid: [],
      slugs: ["postgresql", "performance"],
    });
  });

  it("reports malformed and surplus slugs instead of dropping them", () => {
    expect(parseContentTagSlugs("a,b,c,d,e,f,bad slug!")).toEqual({
      invalid: ["bad slug!", "f"],
      slugs: ["a", "b", "c", "d", "e"],
    });
  });

  it("is empty for nothing", () => {
    expect(parseContentTagSlugs(undefined)).toEqual({ invalid: [], slugs: [] });
  });
});

describe("zodContentTagIds", () => {
  const schema = zodContentTagIds(5);

  it.each([
    [[], true],
    [[1, 2, 3, 4, 5], true],
    [[1, 2, 3, 4, 5, 6], false],
    [[1, 1], false],
    [[0], false],
  ])("%j is valid: %s", (ids, valid) => {
    expect(schema.safeParse(ids).success).toBe(valid);
  });
});
