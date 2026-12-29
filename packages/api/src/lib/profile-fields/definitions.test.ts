import { describe, expect, it } from "vitest";

import type { ProfileFieldSettingsInput } from "./contract";

import {
  canChangeProfileFieldType,
  normalizeProfileFieldSettings,
} from "./definitions";

const label = [{ languageCode: "en", value: "A" }];
let counter = 0;
const newOptionId = () => `opt_${++counter}`;

describe("normalizeProfileFieldSettings", () => {
  it("assigns ids to new choices and keeps existing ones", () => {
    counter = 0;
    const result = normalizeProfileFieldSettings(
      "select",
      { options: [{ id: "keep", label }, { label }], maxSelections: 3 },
      { newOptionId },
    );

    expect(result).toEqual({
      ok: true,
      removedOptionIds: [],
      settings: {
        options: [
          { archived: false, id: "keep", label },
          { archived: false, id: "opt_1", label },
        ],
      },
    });
  });

  it("reports choices an edit drops, so used ones can be refused", () => {
    const result = normalizeProfileFieldSettings(
      "multiselect",
      { options: [{ id: "a", label }] },
      {
        newOptionId,
        previous: {
          options: [
            { archived: false, id: "a", label },
            { archived: false, id: "b", label },
          ],
        },
      },
    );

    expect(result).toMatchObject({ removedOptionIds: ["b"] });
  });

  it.each([
    [
      "select",
      { options: [{ archived: true, id: "a", label }] },
      "options_required",
    ],
    [
      "select",
      {
        options: [
          { id: "a", label },
          { id: "a", label },
        ],
      },
      "duplicate_option",
    ],
    ["integer", { maxValue: 1, minValue: 2 }, "invalid_range"],
    ["date", { maxDate: "2000-01-01", minDate: "2001-01-01" }, "invalid_range"],
    ["text", { maxLength: 300 }, "max_length_too_large"],
  ] as const)("%s refuses %j", (type, input, error) => {
    expect(
      normalizeProfileFieldSettings(type, input as ProfileFieldSettingsInput, {
        newOptionId,
      }),
    ).toEqual({
      error,
      ok: false,
    });
  });

  it("drops options the type does not use", () => {
    expect(
      normalizeProfileFieldSettings(
        "url",
        { maxLength: 5, options: [] },
        { newOptionId },
      ),
    ).toEqual({ ok: true, removedOptionIds: [], settings: {} });
  });
});

describe("canChangeProfileFieldType", () => {
  it.each([
    ["text", "integer", false, true],
    ["text", "textarea", true, true],
    ["textarea", "text", true, false],
    ["select", "multiselect", true, false],
  ] as const)(
    "%s → %s with answers=%s: %s",
    (from, to, hasAnswers, allowed) => {
      expect(canChangeProfileFieldType({ from, hasAnswers, to })).toBe(allowed);
    },
  );
});
