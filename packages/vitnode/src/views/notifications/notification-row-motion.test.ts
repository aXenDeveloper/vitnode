import { expect, it } from "vitest";

import { notificationRowMotion } from "./notification-row-motion";

it.each([
  { previous: [], next: [3, 2] },
  { previous: [3, 2], next: [3, 2, 1] },
  { previous: [3, 2], next: [3, 2] },
])("keeps the first page, pagination and unchanged rows still ($next)", ({ previous, next }) => {
  expect(notificationRowMotion(previous, next)).toEqual({
    entering: new Set(),
    isShifting: false,
    removed: new Set(),
  });
});

it("distinguishes live additions and removals from retained rows", () => {
  expect(notificationRowMotion([3, 2, 1], [4, 3, 1])).toEqual({
    entering: new Set([4]),
    isShifting: true,
    removed: new Set([2]),
  });
});
