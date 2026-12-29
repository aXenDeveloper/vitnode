import { describe, expect, it } from "vitest";

import { definitionOf } from "@/tests/profile-fields";

import type { ProfileFieldAudience, ProfileFieldDefinition } from "./contract";
import type { ProfileFieldViewer } from "./policy";

import {
  canViewProfileFieldAudience,
  effectiveProfileFieldAudience,
  memberProfileFieldAccess,
  profileFieldsRevision,
  widensProfileFieldAudience,
} from "./policy";

describe("canViewProfileFieldAudience", () => {
  const audiences: ProfileFieldAudience[] = [
    "public",
    "members",
    "owner",
    "staff",
  ];
  const matrix: Record<ProfileFieldViewer, boolean[]> = {
    guest: [true, false, false, false],
    member: [true, true, false, false],
    owner: [true, true, true, false],
    staff: [true, true, true, true],
  };

  it.each(Object.entries(matrix))("%s", (viewer, expected) => {
    expect(
      audiences.map(audience =>
        canViewProfileFieldAudience(viewer as ProfileFieldViewer, audience),
      ),
    ).toEqual(expected);
  });
});

describe("audience changes", () => {
  it("keeps an answer at the narrower of its saved and current audience", () => {
    expect(effectiveProfileFieldAudience("public", "owner")).toBe("owner");
    expect(effectiveProfileFieldAudience("owner", "public")).toBe("owner");
  });

  it("only treats a move to more people as widening", () => {
    expect(widensProfileFieldAudience("owner", "public")).toBe(true);
    expect(widensProfileFieldAudience("public", "members")).toBe(false);
  });
});

describe("memberProfileFieldAccess", () => {
  it.each([
    [
      "inactive",
      { status: "disabled" },
      [1],
      true,
      { mode: "hidden", reason: "inactive" },
    ],
    [
      "staff-only, even for an eligible editor",
      { audience: "staff" },
      [1],
      true,
      { mode: "hidden", reason: "staff_only" },
    ],
    [
      "no eligible role",
      { roleIds: [5] },
      [1],
      true,
      { mode: "hidden", reason: "ineligible" },
    ],
    [
      "a secondary role is enough",
      { roleIds: [5] },
      [1, 5],
      true,
      { mode: "editable" },
    ],
    [
      "staff edits",
      { editableBy: "staff" },
      [1],
      true,
      { mode: "readonly", reason: "staff_edits" },
    ],
    [
      "the all-roles lock wins over eligibility",
      { roleIds: [5] },
      [1, 5],
      false,
      { mode: "readonly", reason: "locked" },
    ],
    ["every role", {}, [1], true, { mode: "editable" }],
  ] as const)(
    "%s",
    (_, overrides, memberRoleIds, canEditPersonalInfo, expected) => {
      expect(
        memberProfileFieldAccess({
          canEditPersonalInfo,
          definition: definitionOf(
            overrides as Partial<ProfileFieldDefinition>,
          ),
          memberRoleIds,
        }),
      ).toEqual(expected);
    },
  );
});

describe("profileFieldsRevision", () => {
  const a = { id: 1, version: 1 };
  const b = { id: 2, version: 3 };

  it("ignores order and changes with any version", () => {
    expect(profileFieldsRevision([a, b])).toBe(profileFieldsRevision([b, a]));
    expect(profileFieldsRevision([a, b])).not.toBe(
      profileFieldsRevision([a, { ...b, version: 4 }]),
    );
    expect(profileFieldsRevision([a])).not.toBe(profileFieldsRevision([a, b]));
  });
});
