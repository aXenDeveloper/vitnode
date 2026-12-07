import { describe, expect, it } from "vitest";

import type { GeneralFormValues } from "./general-model";

import {
  draftPublicSettings,
  generalDefaultsOf,
  generalFormIssues,
  generalFormValuesOf,
  inheritedFormValues,
  overridesOfFormValues,
} from "./general-model";

const defaults = generalDefaultsOf({
  metadata: { shortTitle: "Cfg", title: "Config title", twitterSite: "@cfg" },
  webApp: { themeColor: "#FAFAFA" },
});

const inherited = inheritedFormValues(defaults);

const withValues = (values: Partial<GeneralFormValues>): GeneralFormValues => ({
  ...inherited,
  ...values,
});

const override = (value: string) => ({ inherit: false, value });
/** A translated override, in the default language (`en`). */
const inEn = (value: string) => ({
  inherit: false,
  value: [{ languageCode: "en", value }],
});

describe("generalFormValuesOf", () => {
  it("shows config values as inherited while nothing is saved", () => {
    expect(inherited.siteName).toEqual({
      inherit: true,
      value: [{ languageCode: "en", value: "Config title" }],
    });
    expect(inherited.twitterSite).toEqual({ inherit: true, value: "cfg" });
    expect(inherited.themeColor).toEqual({ inherit: true, value: "#fafafa" });
    expect(inherited.socialImage).toEqual({ fileId: null, mode: "inherit" });
  });

  it("tells a cleared text from an inherited one", () => {
    const values = generalFormValuesOf(
      { overrides: { shortName: null } },
      defaults,
    );

    expect(values.shortName).toEqual({ inherit: false, value: [] });
    expect(values.description.inherit).toBe(true);
  });
});

describe("overridesOfFormValues", () => {
  it("publishes nothing for an untouched form", () => {
    expect(overridesOfFormValues(inherited)).toEqual({});
  });

  it("normalizes overrides and keeps clears", () => {
    expect(
      overridesOfFormValues(
        withValues({
          description: inEn("   "),
          logo: 4,
          siteName: inEn("  Forum  "),
          socialImage: { fileId: 8, mode: "image" },
          themeColor: override("#ABC"),
          twitterSite: override("@makers"),
        }),
      ),
    ).toEqual({
      description: null,
      logo: { fileId: 4 },
      siteName: [{ languageCode: "en", value: "Forum" }],
      socialImage: { fileId: 8, mode: "image" },
      themeColor: "#aabbcc",
      twitterSite: "makers",
    });
  });

  it("round-trips what it loads", () => {
    const overrides = {
      appIcon: { icon192FileId: 1, icon512FileId: 2 },
      shortName: null,
      siteName: [
        { languageCode: "en", value: "Saved" },
        { languageCode: "pl", value: "Zapisane" },
      ],
      socialImage: { mode: "none" as const },
    };

    expect(
      overridesOfFormValues(generalFormValuesOf({ overrides }, defaults)),
    ).toEqual(overrides);
  });
});

describe("generalFormIssues", () => {
  it.each([
    [
      "an empty site name",
      { siteName: inEn(" ") },
      "siteName",
      "errors.site_name_required",
    ],
    [
      "a site name over 120",
      { siteName: inEn("x".repeat(121)) },
      "siteName",
      "errors.over_limit",
    ],
    [
      "a short name over 40",
      { shortName: inEn("x".repeat(41)) },
      "shortName",
      "errors.over_limit",
    ],
    [
      "a description over 300",
      { description: inEn("x".repeat(301)) },
      "description",
      "errors.over_limit",
    ],
    [
      "an X handle with spaces",
      { twitterSite: override("my site") },
      "twitterSite",
      "errors.x_handle",
    ],
    [
      "an X handle over 15",
      { twitterSite: override("@" + "x".repeat(16)) },
      "twitterSite",
      "errors.over_limit",
    ],
    [
      "an invalid color",
      { themeColor: override("blue") },
      "themeColor",
      "errors.color",
    ],
    [
      "a chosen social image without a file",
      { socialImage: { fileId: null, mode: "image" as const } },
      "socialImage",
      "errors.social_image",
    ],
  ])("blocks %s", (_, values, field, message) => {
    expect(generalFormIssues(withValues(values), {})).toEqual([
      expect.objectContaining({ field, message }),
    ]);
  });

  it.each([
    ["a name above the recommendation", { siteName: inEn("x".repeat(80)) }],
    ["a description below the recommendation", { description: inEn("Short.") }],
    ["a cleared optional text", { shortName: inEn("") }],
    ["an X handle with @", { twitterSite: override("@makers") }],
    [
      "Polish and emoji within the limit",
      { siteName: inEn("Zażółć 🚀 ".repeat(10).trim()) },
    ],
  ])("allows %s", (_, values) => {
    expect(generalFormIssues(withValues(values), {})).toEqual([]);
  });

  it("never checks inherited config values, however long", () => {
    expect(
      generalFormIssues(
        withValues({
          siteName: {
            inherit: true,
            value: [{ languageCode: "en", value: "x".repeat(500) }],
          },
        }),
        {},
      ),
    ).toEqual([]);
  });

  it("keeps a value saved under older limits acceptable while unchanged", () => {
    const old = "x".repeat(130);

    expect(
      generalFormIssues(withValues({ siteName: inEn(old) }), {
        siteName: old,
      }),
    ).toEqual([]);
  });
});

describe("draftPublicSettings", () => {
  const images = new Map([
    [
      4,
      {
        height: 64,
        id: 4,
        mimeType: "image/png",
        name: "logo.png",
        size: 1,
        url: "https://cdn/4.png",
        width: 256,
      },
    ],
  ]);

  it("previews the draft as the site would read it once saved", () => {
    expect(
      draftPublicSettings(
        withValues({ logo: 4, logoDark: 99, siteName: inEn("Draft") }),
        images,
      ),
    ).toEqual({
      logo: {
        height: 64,
        mimeType: "image/png",
        url: "https://cdn/4.png",
        width: 256,
      },
      siteName: [{ languageCode: "en", value: "Draft" }],
      version: "draft",
    });
  });
});
