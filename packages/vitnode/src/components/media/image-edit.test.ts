import { describe, expect, it } from "vitest";

import { cropBox } from "./image-edit";

describe("image studio crop", () => {
  it("keeps the subject in frame in a right-aligned square", () => {
    expect(cropBox(1600, 900, 1, 100, 50, 1)).toEqual({
      left: 700,
      top: 0,
      w: 900,
      h: 900,
    });
  });
  it("zooms around the selected focus without stretching", () => {
    expect(cropBox(800, 1200, 2, 50, 100, 2)).toEqual({
      left: 200,
      top: 1000,
      w: 400,
      h: 200,
    });
  });
});
