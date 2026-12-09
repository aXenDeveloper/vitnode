import { describe, expect, it } from "vitest";

import type { SiteNavigationDocument } from "./site-navigation";

import {
  isExternalNavigationHref,
  isValidNavigationHref,
  navigationHrefProblem,
} from "./navigation-href";
import {
  normalizeSiteNavigationDocument,
  resolveSiteNavigationText,
  SITE_NAVIGATION_LIMITS,
  siteNavigationIssues,
  siteNavigationTextGuidance,
} from "./site-navigation";

const link = (id: string, overrides: object = {}) => ({
  href: `/${id}`,
  id,
  label: [{ languageCode: "en", value: id }],
  ...overrides,
});

const issuesOf = (document: Partial<SiteNavigationDocument>) =>
  siteNavigationIssues(
    { header: [], mobileBottomBar: [], ...document },
    { defaultLocale: "en" },
  );

describe("hrefs", () => {
  it.each([
    "/discover",
    "/docs/dev",
    "/search?q=a/b#top",
    "https://vitnode.com",
    "https://a.b/c?x=1",
  ])("accepts %s", href => {
    expect(isValidNavigationHref(href)).toBe(true);
  });

  it.each([
    "",
    " /x",
    "//evil.com",
    "javascript:alert(1)",
    "discover",
    "/a b",
    "/a\\b",
    "/a/../admin",
    "/a/%2e%2e/%2Fadmin",
    "http://vitnode.com",
    "HTTP://vitnode.com",
    "https://user:pass@vitnode.com",
    "https://",
    `/${"x".repeat(2048)}`,
  ])("rejects %s", href => {
    expect(isValidNavigationHref(href)).toBe(false);
  });

  it("tells an external address from a path on this site", () => {
    expect(isExternalNavigationHref("https://vitnode.com")).toBe(true);
    expect(isExternalNavigationHref("mailto:hi@vitnode.com")).toBe(true);
    expect(isExternalNavigationHref("//cdn.example")).toBe(true);
    expect(isExternalNavigationHref("/discover")).toBe(false);
  });

  it.each([
    ["  ", "empty"],
    [`/${"x".repeat(2048)}`, "too_long"],
    ["forum", "invalid"],
    [" /forum ", null],
  ] as const)("names the problem of %j", (href, problem) => {
    expect(navigationHrefProblem(href)).toBe(problem);
  });
});

describe("siteNavigationIssues", () => {
  it("accepts a valid document", () => {
    expect(
      issuesOf({
        header: [link("docs", { items: [link("guides")] })],
        mobileBottomBar: [link("forum")],
      }),
    ).toEqual([]);
  });

  it("requires a label in the default language only", () => {
    expect(
      issuesOf({
        mobileBottomBar: [
          link("forum", { label: [{ languageCode: "pl", value: "Forum" }] }),
        ],
      }),
    ).toEqual([
      {
        code: "label_required",
        languageCode: "en",
        path: ["mobileBottomBar", 0, "label"],
      },
    ]);
  });

  it("refuses text over the hard limit, in any language, but not over the recommendation", () => {
    const overLimit = "x".repeat(41);
    const overRecommendation = "x".repeat(20);

    expect(
      issuesOf({
        mobileBottomBar: [
          link("a", {
            label: [
              { languageCode: "en", value: overRecommendation },
              { languageCode: "pl", value: overLimit },
            ],
          }),
        ],
      }),
    ).toEqual([
      expect.objectContaining({
        code: "label_over_limit",
        count: 41,
        languageCode: "pl",
        max: 40,
      }),
    ]);
  });

  it("counts graphemes, not code units", () => {
    expect(
      siteNavigationTextGuidance("mobileLabel", "👩‍👩‍👧‍👦".repeat(12)),
    ).toMatchObject({ count: 12, state: "ok" });
  });

  it.each([
    [
      "header rows",
      {
        header: Array.from(
          { length: SITE_NAVIGATION_LIMITS.header + 1 },
          (_, i) => link(`h${String(i)}`),
        ),
      },
      "too_many_header",
    ],
    [
      "dropdown links",
      {
        header: [
          link("menu", {
            items: Array.from(
              { length: SITE_NAVIGATION_LIMITS.children + 1 },
              (_, i) => link(`c${String(i)}`),
            ),
          }),
        ],
      },
      "too_many_children",
    ],
    [
      "links in all",
      {
        header: Array.from({ length: 6 }, (_, i) =>
          link(`d${String(i)}`, {
            items: Array.from({ length: 10 }, (_, j) =>
              link(`d${String(i)}-${String(j)}`),
            ),
          }),
        ),
      },
      "too_many_total",
    ],
    [
      "shortcuts",
      {
        mobileBottomBar: Array.from(
          { length: SITE_NAVIGATION_LIMITS.mobileBottomBar + 1 },
          (_, i) => link(`m${String(i)}`),
        ),
      },
      "too_many_mobile",
    ],
  ])("limits %s", (_, document, code) => {
    expect(issuesOf(document).map(issue => issue.code)).toEqual([code]);
  });

  it("refuses a duplicated row id", () => {
    expect(
      issuesOf({ header: [link("same")], mobileBottomBar: [link("same")] }),
    ).toEqual([{ code: "duplicate_id", path: ["mobileBottomBar", 0] }]);
  });
});

describe("normalizeSiteNavigationDocument", () => {
  it("trims, drops blank translations and default flags, and keeps languages that are not enabled", () => {
    expect(
      normalizeSiteNavigationDocument({
        header: [
          {
            href: " /docs ",
            icon: null,
            id: "docs",
            isOpenInNewTab: false,
            items: [],
            label: [
              { languageCode: "xx", value: " Old " },
              { languageCode: "en", value: " Docs " },
              { languageCode: "pl", value: "   " },
            ],
          },
        ],
        mobileBottomBar: [],
      }),
    ).toEqual({
      header: [
        {
          href: "/docs",
          id: "docs",
          label: [
            { languageCode: "en", value: "Docs" },
            { languageCode: "xx", value: "Old" },
          ],
        },
      ],
      mobileBottomBar: [],
    });
  });
});

describe("resolveSiteNavigationText", () => {
  const label = [
    { languageCode: "en", value: "Docs" },
    { languageCode: "pl", value: "Dokumentacja" },
  ];

  it.each([
    ["pl", label, "Dokumentacja"],
    ["de", label, "Docs"],
    ["de", [{ languageCode: "pl", value: "Dokumentacja" }], "Dokumentacja"],
    ["de", [], ""],
  ])("in %s", (locale, value, expected) => {
    expect(
      resolveSiteNavigationText(value, { defaultLocale: "en", locale }),
    ).toBe(expected);
  });
});
