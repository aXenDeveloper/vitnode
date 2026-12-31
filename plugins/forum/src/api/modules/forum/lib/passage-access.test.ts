import { describe, expect, it } from "vitest";

import type { PassageRule } from "@/protected/contract";

import {
  duplicatesPublicText,
  passageHint,
  zodPassage,
} from "@/protected/contract";

import { mayRevealPassage } from "./passage-access";

const now = Date.parse("2030-01-15T12:00:00Z");
const reader = {
  author: false,
  member: true,
  now,
  reacted: async () => await Promise.resolve(false),
  replied: async () => await Promise.resolve(false),
  roles: async () => await Promise.resolve([2, 9]),
  wroteAtLeast: async (min: number) => await Promise.resolve(min <= 10),
};

describe("protected passages", () => {
  const cases: [PassageRule, boolean][] = [
    [{ kind: "member" }, true],
    [{ kind: "roles", ids: [7, 9] }, true],
    [{ kind: "roles", ids: [1, 4] }, false],
    [{ kind: "posts", minimum: 10 }, true],
    [{ kind: "posts", minimum: 11 }, false],
    [{ kind: "reaction" }, false],
    [{ kind: "reply" }, false],
    [{ kind: "date", at: new Date(now + 1).toISOString() }, false],
    [{ kind: "date", at: new Date(now).toISOString() }, true],
  ];

  it.each(cases)("checks %o on each reveal", async (rule, expected) => {
    expect(await mayRevealPassage(rule, reader)).toBe(expected);
    expect(await mayRevealPassage(rule, { ...reader, member: false })).toBe(
      rule.kind === "date" && expected,
    );
    expect(await mayRevealPassage(rule, { ...reader, author: true })).toBe(
      true,
    );
  });

  it("requires the requested action, including after a reaction disappears", async () => {
    const yes = async () => await Promise.resolve(true);
    const reacted = { ...reader, reacted: yes };
    const replied = { ...reader, replied: yes };

    expect(await mayRevealPassage({ kind: "reply" }, reacted)).toBe(false);
    expect(await mayRevealPassage({ kind: "reply" }, replied)).toBe(true);
    expect(await mayRevealPassage({ kind: "reaction" }, reacted)).toBe(true);
    expect(await mayRevealPassage({ kind: "reaction" }, reader)).toBe(false);
  });

  it("leaves the selected role IDs out of hints", () => {
    expect(passageHint({ kind: "roles", ids: [2, 17] })).toEqual({
      kind: "roles",
      minimum: null,
      at: null,
    });
  });

  it.each([
    { kind: "roles", ids: [] },
    { kind: "member", userId: 99 },
    { kind: "date", at: "tomorrow" },
    { kind: "posts", minimum: 0 },
    { kind: "posts", minimum: 10001 },
    { kind: "unknown" },
  ])("rejects malformed or forged rules %o", rule => {
    expect(zodPassage.safeParse({ rule, text: "hidden" }).success).toBe(false);
  });

  it("catches Undo restoring a passage in the public title or body", () => {
    expect(duplicatesPublicText("a secret", "No title", "a\nsecret")).toBe(
      true,
    );
    expect(duplicatesPublicText("a secret", "a secret", "hello")).toBe(true);
    expect(duplicatesPublicText("a secret", "No title", "hello")).toBe(false);
  });
});
