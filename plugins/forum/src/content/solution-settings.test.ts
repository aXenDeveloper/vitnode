import { describe, expect, it } from "vitest";

import { resolveForumSolutions } from "./solution-settings";

const forum = (id: number, parentId: null | number, mode: unknown = null) => ({
  id,
  mode,
  parentId,
});

describe("resolveForumSolutions", () => {
  it("leaves a top-level forum without a value off", () => {
    expect(resolveForumSolutions([forum(1, null)])).toEqual(new Set());
  });

  it("lets subforums inherit the nearest value, and override it", () => {
    const enabled = resolveForumSolutions([
      forum(1, null, "enabled"),
      forum(2, 1),
      forum(3, 2),
      forum(4, 1, "disabled"),
      forum(5, 4),
      forum(6, 5, "enabled"),
      forum(7, null, "disabled"),
      forum(8, 7),
    ]);

    expect([...enabled].sort((a, b) => a - b)).toEqual([1, 2, 3, 6]);
  });

  it.each(["inherit", null, "maybe"])("treats %s as inheriting", mode => {
    expect(
      resolveForumSolutions([forum(1, null, "enabled"), forum(2, 1, mode)]),
    ).toEqual(new Set([1, 2]));
  });

  it("ends a cycle or a missing parent at the default", () => {
    expect(
      resolveForumSolutions([forum(1, 2), forum(2, 1), forum(3, 99)]),
    ).toEqual(new Set());
  });

  it("resolves forums listed before their parents", () => {
    expect(
      resolveForumSolutions([
        forum(3, 2),
        forum(2, 1),
        forum(1, null, "enabled"),
      ]),
    ).toEqual(new Set([1, 2, 3]));
  });
});
