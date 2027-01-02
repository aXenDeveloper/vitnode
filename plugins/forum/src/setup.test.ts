import { describe, expect, it } from "vitest";

import { mergeAudience } from "./setup";

const roles = (...roleIds: number[]) => ({ mode: "roles" as const, roleIds });

describe("mergeAudience", () => {
  it.each([
    ["sets a rule the forum lacks", undefined, roles(4), roles(4)],
    ["adds roles that are missing", roles(4, 9), roles(4, 3), roles(4, 9, 3)],
    ["leaves a list that has them", roles(3, 4), roles(4), null],
    ["never opens what staff closed", roles(4), { mode: "everyone" }, null],
    ["never closes what staff opened", { mode: "members" }, roles(4), null],
  ] as const)("%s", (_, current, wanted, expected) => {
    expect(
      mergeAudience(
        current && "roleIds" in current
          ? { ...current, roleIds: [...current.roleIds] }
          : current,
        "roleIds" in wanted
          ? { ...wanted, roleIds: [...wanted.roleIds] }
          : wanted,
      ),
    ).toEqual(expected);
  });
});
