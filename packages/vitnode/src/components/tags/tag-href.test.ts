import { describe, expect, it } from "vitest";

import { contentTagSearchHref, splitPastedTagLabels } from "./tag-href";

describe("contentTagSearchHref", () => {
  it.each([
    [[], undefined, "/search"],
    [["espresso"], undefined, "/search?tags=espresso"],
    [
      ["espresso", "grinders"],
      "hand grinder",
      "/search?search=hand+grinder&tags=espresso,grinders",
    ],
  ])("%j with %j links to %s", (slugs, term, href) => {
    expect(contentTagSearchHref(slugs, term)).toBe(href);
  });
});

describe("splitPastedTagLabels", () => {
  it("splits a pasted list and drops hashes, blanks and repeats", () => {
    expect(
      splitPastedTagLabels("#Espresso, grinders;\n\n#Espresso\tLatte art, "),
    ).toEqual(["Espresso", "grinders", "Latte art"]);
  });
});
