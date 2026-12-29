import { expect, it } from "vitest";

import { textStagger } from "./text-stagger";

it.each([
  [0, 0.09, 0],
  [1, 0.09, 0],
  [4, 0.09, 0.27],
  [60, 0.09, 0.3],
  [60, 0, 0],
])(
  "spreads %i text units at a requested step of %f seconds",
  (count, step, last) => {
    expect(textStagger(count, step) * Math.max(0, count - 1)).toBeCloseTo(last);
  },
);
