import { expect, it } from "vitest";

import { isPictureUrl } from "./picture";
import { sentSizeOf } from "./picture-upload";

it("tells a file from the name of an icon", () => {
  expect(
    ["/lamp.jpg", "https://cdn.test/a.webp", "lamp", "💡", "", null].map(
      isPictureUrl,
    ),
  ).toEqual([true, true, false, false, false, false]);
});

it.each([
  [4000, 3000, 1600, 1200],
  [3000, 4000, 1200, 1600],
  [800, 600, 800, 600],
  [5000, 1, 1600, 1],
])("sends %i×%i as %i×%i", (width, height, toWidth, toHeight) => {
  expect(sentSizeOf({ height, width })).toEqual({
    height: toHeight,
    width: toWidth,
  });
});
