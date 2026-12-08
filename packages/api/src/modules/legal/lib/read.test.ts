import { describe, expect, it } from "vitest";

import type { LegalVersionMeta } from "@/lib/legal.server";

import type { LegalVersionRow } from "./read";

import { comparisonLanguage, legalPublicCacheControl } from "./read";

const NOW = new Date("2027-06-01T12:00:00.000Z");

const upcomingIn = (seconds: number): LegalVersionMeta => ({
  action: "inform",
  announcedAt: NOW,
  defaultLanguageCode: "en",
  effectiveAt: new Date(NOW.getTime() + seconds * 1000),
  id: 2,
  kind: "terms",
  version: 2,
});

const row = (
  defaultLanguageCode: string,
  languages: string[],
): LegalVersionRow =>
  ({
    defaultLanguageCode,
    translations: languages.map(languageCode => ({ languageCode })),
  }) as unknown as LegalVersionRow;

describe("legalPublicCacheControl", () => {
  it.each([
    ["no upcoming version", null, "public, max-age=60, s-maxage=60"],
    [
      "an upcoming version far away",
      upcomingIn(3600),
      "public, max-age=60, s-maxage=60",
    ],
    [
      "an upcoming version 30 seconds away",
      upcomingIn(30.9),
      "public, max-age=30, s-maxage=30",
    ],
    ["an upcoming version due now", upcomingIn(0), "no-store"],
    ["an upcoming version already due", upcomingIn(-5), "no-store"],
  ])("caches %s as %s", (_label, upcoming, expected) => {
    expect(legalPublicCacheControl(upcoming, NOW)).toBe(expected);
  });

  it("never allows stale-while-revalidate", () => {
    expect(legalPublicCacheControl(null, NOW)).not.toContain(
      "stale-while-revalidate",
    );
  });
});

describe("comparisonLanguage", () => {
  it.each([
    [
      "the reader's language when both sides have it",
      row("en", ["en", "pl"]),
      row("en", ["en", "pl"]),
      "pl",
      { languageCode: "pl", mismatch: false },
    ],
    [
      "the newer default when the older side lacks the reader's language",
      row("en", ["en"]),
      row("en", ["en", "pl"]),
      "pl",
      { languageCode: "en", mismatch: false },
    ],
    [
      "a mismatch when the older side lacks the newer default",
      row("pl", ["pl"]),
      row("en", ["en"]),
      "de",
      { languageCode: "en", mismatch: true },
    ],
    [
      "the reader's language with nothing to compare against",
      undefined,
      row("en", ["en", "pl"]),
      "pl",
      { languageCode: "pl", mismatch: false },
    ],
  ])("picks %s", (_label, before, after, requested, expected) => {
    expect(comparisonLanguage(before, after, requested)).toEqual(expected);
  });
});
