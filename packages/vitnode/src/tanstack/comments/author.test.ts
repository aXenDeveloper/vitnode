import { expect, it } from "vitest";

import { contentCommentAttribution, contentCommentAuthor } from "./author";

const guest = {
  author: null,
  authorAttribution: { name: "Kasia", type: "guest" },
};

it("reads a guest's name without making them a person", () => {
  expect(contentCommentAttribution(guest)).toEqual(guest.authorAttribution);
  expect(contentCommentAuthor(guest)).toBeNull();
});

it.each([
  ["a removed comment", null],
  ["a type without attributions", { author: null }],
  ["an attribution of a newer API", { authorAttribution: { type: "bot" } }],
])("has none for %s", (_label, record) => {
  expect(contentCommentAttribution(record)).toBeNull();
});
