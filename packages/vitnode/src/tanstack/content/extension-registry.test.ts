import { expect, it } from "vitest";

import { buildContentExtensions } from "./extension-registry";

const item = {
  id: "notice",
  targets: ["a", "a"],
  slots: { sidebar: () => null },
};
it("scopes by plugin, target and slot and keeps priority stable", () => {
  const read = buildContentExtensions([
    { pluginId: "first", contentExtensions: [item] },
    { pluginId: "second", contentExtensions: [{ ...item, order: -1 }] },
  ]);
  expect(read("a", "sidebar").map(x => JSON.parse(x.key)[0])).toEqual([
    "second",
    "first",
  ]);
  expect(read("a", "composer")).toEqual([]);
  expect(read("b", "sidebar")).toEqual([]);
});
it("rejects duplicated ids inside a plugin", () => {
  expect(() =>
    buildContentExtensions([
      { pluginId: "x", contentExtensions: [item, item] },
    ]),
  ).toThrow(/Duplicate/);
});
