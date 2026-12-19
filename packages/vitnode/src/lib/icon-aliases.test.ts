import { expect, it } from "vitest";

import { aliases, names } from "../icon-data/_index";
import { legacyIconNames } from "./icon-aliases";

it("maps historical picker IDs directly to glyphs without shadowing Phosphor names", () => {
  const native = new Set(names);
  const invalid = Object.entries(legacyIconNames).filter(
    ([key, name]) =>
      native.has(key) || Object.hasOwn(aliases, key) || !native.has(name),
  );

  expect(invalid).toEqual([]);
});
