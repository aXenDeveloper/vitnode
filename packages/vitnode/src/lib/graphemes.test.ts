import { expect, it } from "vitest";

import { toGraphemes } from "./graphemes";

it("splits plain labels while preserving multi-code-unit graphemes", () => {
  expect(toGraphemes("A ~")).toEqual(["A", " ", "~"]);
  expect(toGraphemes("e\u0301\r\n👩🏽‍💻")).toEqual(["e\u0301", "\r\n", "👩🏽‍💻"]);
});
