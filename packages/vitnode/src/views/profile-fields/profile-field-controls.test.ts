import type { ProfileFieldFormField } from "@vitnode/api/lib/profile-fields/form";

import { describe, expect, it } from "vitest";

import {
  confirmedProfileFieldIds,
  fromProfileFieldFormValue,
  profileFieldChanges,
  toProfileFieldFormValue,
} from "./profile-field-controls";

const field = (
  overrides: Partial<ProfileFieldFormField>,
): ProfileFieldFormField => ({
  access: "editable",
  audience: "public",
  description: [],
  eligible: true,
  id: 1,
  key: "custom.x",
  label: [],
  missing: false,
  pendingAudience: false,
  position: 0,
  readonlyReason: null,
  required: false,
  savedAudience: null,
  settings: {},
  status: "active",
  type: "text",
  value: null,
  ...overrides,
});

describe("checkbox answers", () => {
  it.each([
    [true, true],
    [false, false],
    [null, null],
  ])(
    "round-trips %j, keeping false distinct from no answer",
    (value, control) => {
      const checkbox = field({ type: "checkbox", value });

      expect(toProfileFieldFormValue(checkbox)).toBe(control);
      expect(fromProfileFieldFormValue(checkbox, control)).toBe(value);
    },
  );
});

describe("profileFieldChanges", () => {
  it("sends only changed, editable answers, and null for a cleared one", () => {
    const fields = [
      field({ id: 1, value: "same" }),
      field({ id: 2, value: "old" }),
      field({ id: 3, type: "integer", value: 5 }),
      field({ access: "readonly", id: 4, value: "locked" }),
      field({ id: 5, type: "checkbox", value: null }),
    ];

    expect(
      profileFieldChanges(fields, {
        pf_1: "same",
        pf_2: "new",
        pf_3: null,
        pf_4: "changed",
        pf_5: false,
      }),
    ).toEqual({ 2: "new", 3: null, 5: false });
  });

  it("answers an untouched required switch with No only for members", () => {
    const fields = [
      field({ id: 1, required: true, type: "checkbox" }),
      field({ id: 2, type: "checkbox" }),
    ];
    const values = { pf_1: null, pf_2: null };

    expect(
      profileFieldChanges(fields, values, { enforceRequired: true }),
    ).toEqual({ 1: false });
    expect(profileFieldChanges(fields, values)).toEqual({});
  });

  it("confirms a widened audience only when ticked", () => {
    const fields = [
      field({ id: 1, pendingAudience: true, value: "a" }),
      field({ id: 2, pendingAudience: true, value: "b" }),
    ];

    expect(
      confirmedProfileFieldIds(fields, { pfc_1: true, pfc_2: false }),
    ).toEqual([1]);
  });
});
