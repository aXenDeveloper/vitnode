import { expect, it } from "vitest";

import { counted } from "./inventory.server";

it.each([
  [1, "topic", "1 topic"],
  [0, "article", "0 articles"],
  [2, "category", "2 categories"],
  [3, "survey", "3 surveys"],
])("counts %i %s", (count, noun, text) => {
  expect(counted(count, noun)).toBe(text);
});
