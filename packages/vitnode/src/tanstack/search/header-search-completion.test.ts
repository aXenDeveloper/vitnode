import { expect, it } from "vitest";

import {
  acceptsSearchCompletion,
  isSearchCompletion,
} from "./header-search-completion";

it("releases Tab once the typed title already matches, including case differences", () => {
  expect(isSearchCompletion("vit", "VitNode")).toBe(true);
  expect(isSearchCompletion("vitnode", "VitNode")).toBe(false);
  expect(isSearchCompletion("vit", "Using VitNode")).toBe(false);
  expect(isSearchCompletion("vit", "VitNode".repeat(20))).toBe(false);
});

it("respects keyboard selection, navigation and editing in the middle of a term", () => {
  const end = { selectionStart: 3, selectionEnd: 3, value: "vit" };
  const tab = {
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    key: "Tab",
    currentTarget: end,
  };
  expect(acceptsSearchCompletion(tab)).toBe(true);
  expect(acceptsSearchCompletion({ ...tab, shiftKey: true })).toBe(false);
  expect(
    acceptsSearchCompletion({
      ...tab,
      currentTarget: { ...end, selectionStart: 0 },
    }),
  ).toBe(false);
  const right = { ...tab, key: "ArrowRight" };
  expect(acceptsSearchCompletion(right)).toBe(true);
  expect(acceptsSearchCompletion({ ...right, ctrlKey: true })).toBe(false);
  expect(
    acceptsSearchCompletion({
      ...right,
      currentTarget: { ...end, selectionStart: 1, selectionEnd: 1 },
    }),
  ).toBe(false);
});
