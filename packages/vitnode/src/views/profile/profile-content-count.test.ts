import { expect, it } from "vitest";

import { profileTotals } from "./profile-content-count";

it("keeps excluded topics and replies in browse totals and counts other plugins", () => {
  const types = { "forum.topic": 12, "forum.comment": 40, "blog.article": 5 };
  expect(
    profileTotals({
      types,
      profileTypes: {
        "forum.topic": 10,
        "forum.comment": 20,
        "blog.article": 5,
      },
    }),
  ).toEqual({ count: 35, total: 57 });
  expect(profileTotals({ types, profileTypes: {} })).toEqual({
    count: 0,
    total: 57,
  });
  expect(profileTotals({ types })).toEqual({ count: 57, total: 57 });
});
