import { describe, expect, it } from "vitest";

import { takeComment } from "./comments";

const speed = { authorId: 2, parentId: null, text: "Speed. Always speed." };

describe("takeComment", () => {
  it("finds a comment by its author, parent and words", () => {
    const left = [{ ...speed, id: 7 }];

    expect(takeComment(left, { ...speed, authorId: 3 })).toBeUndefined();
    expect(takeComment(left, { ...speed, parentId: 4 })).toBeUndefined();
    expect(takeComment(left, { ...speed, text: "Speed.\nAlways speed." })).toBe(
      7,
    );
  });

  it("matches one comment once, so the same words twice stay two", () => {
    const left = [{ ...speed, id: 7 }];

    expect(takeComment(left, speed)).toBe(7);
    expect(takeComment(left, speed)).toBeUndefined();
  });
});
