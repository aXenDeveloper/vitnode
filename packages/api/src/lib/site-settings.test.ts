import { describe, expect, it } from "vitest";

import {
  countGraphemes,
  countGraphemesFallback,
  isValidXHandle,
  normalizeHexColor,
  normalizeXHandle,
  resolveSiteIdentity,
  siteTextGuidance,
  zodSiteSettingsOverridesInput,
} from "./site-settings";

describe("countGraphemes", () => {
  it.each([
    ["ASCII", "VitNode Forum", 13],
    ["Polish diacritics", "Zażółć gęślą jaźń", 17],
    ["family emoji (ZWJ)", "👨‍👩‍👧‍👦", 1],
    ["flag", "🇵🇱", 1],
    ["skin tone", "👍🏽ok", 3],
    ["combining accent", "é", 1],
    ["variation selector", "❤️", 1],
    ["empty", "", 0],
  ])("counts %s as one character per visible symbol", (_, value, count) => {
    expect(countGraphemes(value)).toBe(count);
    expect(countGraphemesFallback(value)).toBe(count);
  });
});

describe("siteTextGuidance", () => {
  it.each([
    ["siteName", "", "empty"],
    ["siteName", "x".repeat(60), "ok"],
    ["siteName", "x".repeat(61), "long"],
    ["siteName", "x".repeat(121), "over_limit"],
    ["shortName", "x".repeat(13), "long"],
    ["description", "x".repeat(119), "short"],
    ["description", "x".repeat(140), "ok"],
    ["description", "x".repeat(161), "long"],
    ["description", "x".repeat(301), "over_limit"],
    ["twitterSite", "@vitnode", "ok"],
  ] as const)("%s with %#: %s", (field, value, state) => {
    expect(siteTextGuidance(field, value).state).toBe(state);
  });

  it("measures the trimmed text, as it is saved", () => {
    expect(siteTextGuidance("siteName", "  Forum  ").count).toBe(5);
  });

  it("counts an X handle without its @", () => {
    expect(siteTextGuidance("twitterSite", "@vitnode").count).toBe(7);
  });
});

describe("X handles", () => {
  it.each([
    ["@vitnode", "vitnode"],
    ["  vitnode ", "vitnode"],
    ["", ""],
  ])("normalizes %j to %j", (input, output) => {
    expect(normalizeXHandle(input)).toBe(output);
  });

  it.each([
    ["vitnode", true],
    ["a_1", true],
    ["x".repeat(15), true],
    ["x".repeat(16), false],
    ["zażółć", false],
    ["with space", false],
    ["", false],
  ])("%j is valid: %s", (handle, valid) => {
    expect(isValidXHandle(handle)).toBe(valid);
  });
});

describe("normalizeHexColor", () => {
  it.each([
    ["#1F2937", "#1f2937"],
    ["abc", "#aabbcc"],
    [" #ABC ", "#aabbcc"],
    ["red", null],
    ["#12345", null],
  ])("%j -> %j", (input, output) => {
    expect(normalizeHexColor(input)).toBe(output);
  });
});

describe("zodSiteSettingsOverridesInput", () => {
  const parse = (value: unknown) =>
    zodSiteSettingsOverridesInput.safeParse(value);

  it("accepts text above the recommendation but within the limit", () => {
    const result = parse({
      description: "x".repeat(200),
      shortName: "A longer short name",
      siteName: "x".repeat(100),
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ["siteName", "x".repeat(121)],
    ["shortName", "x".repeat(41)],
    ["description", "x".repeat(301)],
    ["twitterSite", "x".repeat(16)],
  ])("refuses %s above its hard limit", (field, value) => {
    expect(parse({ [field]: value }).success).toBe(false);
  });

  it("refuses an empty site name", () => {
    expect(parse({ siteName: "   " }).success).toBe(false);
  });

  it("counts characters, not UTF-16 units: 120 emoji fit", () => {
    expect(parse({ siteName: "🚀".repeat(120) }).success).toBe(true);
  });

  it("normalizes what it stores", () => {
    expect(
      parse({
        backgroundColor: "#FFF",
        description: "",
        shortName: "  Hub  ",
        siteName: " Forum ",
        twitterSite: "@krakow_makers",
      }).data,
    ).toEqual({
      backgroundColor: "#ffffff",
      description: null,
      shortName: "Hub",
      siteName: "Forum",
      twitterSite: "krakow_makers",
    });
  });

  it("keeps an explicit clear apart from inheriting", () => {
    expect(parse({ twitterSite: null }).data).toEqual({ twitterSite: null });
    expect(parse({}).data).toEqual({});
  });

  it("refuses unknown keys and a chosen image without a file", () => {
    expect(parse({ title: "x" }).success).toBe(false);
    expect(parse({ socialImage: { mode: "image" } }).success).toBe(false);
  });
});

describe("resolveSiteIdentity", () => {
  const web = {
    description: "Web description",
    shortTitle: "Web",
    title: "Web title",
    twitterSite: "@web",
  };

  it("keeps each consumer's own defaults while nothing is saved", () => {
    expect(resolveSiteIdentity(web, {})).toEqual({
      description: "Web description",
      ogImage: "generated",
      shortTitle: "Web",
      title: "Web title",
      twitterSite: "@web",
    });
    expect(resolveSiteIdentity({ title: "API" }, null).shortTitle).toBe("API");
  });

  it("applies overrides and clears", () => {
    expect(
      resolveSiteIdentity(web, {
        description: null,
        shortName: null,
        siteName: "Saved",
        socialImage: { mode: "none" },
        twitterSite: null,
      }),
    ).toEqual({
      description: undefined,
      ogImage: false,
      shortTitle: "Saved",
      title: "Saved",
      twitterSite: undefined,
    });
  });

  it("uses a chosen social image's URL", () => {
    expect(
      resolveSiteIdentity(web, {
        socialImage: {
          image: {
            height: 630,
            mimeType: "image/png",
            url: "https://cdn/x.png",
            width: 1200,
          },
          mode: "image",
        },
      }).ogImage,
    ).toBe("https://cdn/x.png");
  });
});
