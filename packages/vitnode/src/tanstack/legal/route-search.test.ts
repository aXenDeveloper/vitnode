import { describe, expect, it } from "vitest";

import {
  normalizeLegalChangesSearch,
  normalizeTermsAcceptSearch,
} from "./route-search";

describe("normalizeLegalChangesSearch", () => {
  it.each([
    [{ from: 3 }, { from: 3 }],
    [{ from: "2" }, { from: 2 }],
    [{ from: 0 }, {}],
    [{ from: -1 }, {}],
    [{ from: 1.5 }, {}],
    [{ from: "abc" }, {}],
    [{ from: "" }, {}],
    [{}, {}],
  ])("reads %o as %o", (input, expected) => {
    expect(normalizeLegalChangesSearch(input)).toEqual(expected);
  });
});

describe("normalizeTermsAcceptSearch", () => {
  it.each([
    [{ returnTo: "/forum" }, { returnTo: "/forum" }],
    [{ returnTo: "" }, {}],
    [{ returnTo: 5 }, {}],
    [{}, {}],
  ])("reads %o as %o", (input, expected) => {
    expect(normalizeTermsAcceptSearch(input)).toEqual(expected);
  });
});
