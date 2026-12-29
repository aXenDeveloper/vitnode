import { describe, expect, it } from "vitest";

import { choices, definitionOf } from "@/tests/profile-fields";

import { PROFILE_FIELD_LIMITS, profileFieldKeyProblem } from "./contract";
import { isEmptyProfileFieldValue, validateProfileFieldValue } from "./values";

const check = (
  overrides: Parameters<typeof definitionOf>[0],
  raw: unknown,
  previous?: unknown,
) => validateProfileFieldValue(definitionOf(overrides), raw, { previous });

describe("validateProfileFieldValue", () => {
  it.each([
    ["text trims", { type: "text" }, "  Mira  ", { ok: true, value: "Mira" }],
    ["blank text clears", { type: "text" }, "   ", { ok: true, value: null }],
    ["null clears", { type: "url" }, null, { ok: true, value: null }],
    [
      "short text refuses a line break",
      { type: "text" },
      "a\nb",
      { error: "invalid_text", ok: false },
    ],
    [
      "multiline keeps line breaks",
      { type: "textarea" },
      "a\r\nb",
      { ok: true, value: "a\nb" },
    ],
    [
      "control characters are refused",
      { type: "textarea" },
      "a\u0007b",
      { error: "invalid_text", ok: false },
    ],
    [
      "own max length",
      { settings: { maxLength: 3 }, type: "text" },
      "abcd",
      { error: "too_long", ok: false },
    ],
    [
      "https URL is normalized",
      { type: "url" },
      "https://Example.com",
      { ok: true, value: "https://example.com/" },
    ],
    [
      "javascript: is not a web URL",
      { type: "url" },
      "javascript:alert(1)",
      { error: "invalid_url", ok: false },
    ],
    [
      "ftp is not allowed",
      { type: "url" },
      "ftp://example.com",
      { error: "invalid_url", ok: false },
    ],
    [
      "credentials in a URL are refused",
      { type: "url" },
      "https://user:pass@example.com",
      { error: "invalid_url", ok: false },
    ],
    ["zero is an answer", { type: "integer" }, 0, { ok: true, value: 0 }],
    [
      "a fraction is not an integer",
      { type: "integer" },
      1.5,
      { error: "invalid_type", ok: false },
    ],
    [
      "integer range",
      { settings: { maxValue: 10, minValue: 1 }, type: "integer" },
      11,
      { error: "out_of_range", ok: false },
    ],
    [
      "numbers as text are refused",
      { type: "integer" },
      "5",
      { error: "invalid_type", ok: false },
    ],
    [
      "false is an answer",
      { type: "checkbox" },
      false,
      { ok: true, value: false },
    ],
    [
      "leap day",
      { type: "date" },
      "2024-02-29",
      { ok: true, value: "2024-02-29" },
    ],
    [
      "not a calendar day",
      { type: "date" },
      "2023-02-29",
      { error: "invalid_date", ok: false },
    ],
    [
      "a timestamp is not a day",
      { type: "date" },
      "2024-02-29T23:00:00Z",
      { error: "invalid_date", ok: false },
    ],
    [
      "earliest day is inclusive",
      { settings: { minDate: "2000-01-01" }, type: "date" },
      "2000-01-01",
      { ok: true, value: "2000-01-01" },
    ],
    [
      "before the earliest day",
      { settings: { minDate: "2000-01-01" }, type: "date" },
      "1999-12-31",
      { error: "out_of_range", ok: false },
    ],
  ] as const)("%s", (_, overrides, raw, expected) => {
    expect(check(overrides, raw)).toEqual(expected);
  });

  const select = {
    settings: choices({ id: "a" }, { archived: true, id: "old" }),
    type: "select",
  } as const;
  const multi = {
    settings: {
      ...choices({ id: "a" }, { id: "b" }, { archived: true, id: "old" }),
      maxSelections: 2,
    },
    type: "multiselect",
  } as const;

  it.each([
    [
      "an unknown choice",
      select,
      "nope",
      undefined,
      { error: "unknown_option", ok: false },
    ],
    [
      "a new pick of a retired choice",
      select,
      "old",
      undefined,
      { error: "archived_option", ok: false },
    ],
    [
      "a retired choice the answer already holds",
      select,
      "old",
      "old",
      { ok: true, value: "old" },
    ],
    [
      "duplicates",
      multi,
      ["a", "a"],
      undefined,
      { error: "duplicate_option", ok: false },
    ],
    [
      "more than allowed",
      multi,
      ["a", "b", "old"],
      ["old"],
      { error: "too_many_selections", ok: false },
    ],
    [
      "definition order",
      multi,
      ["b", "a"],
      undefined,
      { ok: true, value: ["a", "b"] },
    ],
    ["no selection clears", multi, [], undefined, { ok: true, value: null }],
    [
      "a held retired choice among new ones",
      multi,
      ["old", "a"],
      ["old"],
      { ok: true, value: ["a", "old"] },
    ],
  ] as const)("choices: %s", (_, overrides, raw, previous, expected) => {
    expect(check(overrides, raw, previous)).toEqual(expected);
  });
});

describe("isEmptyProfileFieldValue", () => {
  it.each([
    [null, true],
    ["  ", true],
    [[], true],
    [false, false],
    [0, false],
  ])("%j → %s", (value, empty) => {
    expect(isEmptyProfileFieldValue(value)).toBe(empty);
  });
});

describe("profileFieldKeyProblem", () => {
  it.each([
    ["website", null],
    ["favorite_language", null],
    ["email", "reserved"],
    ["first_name", "reserved"],
    ["firstname", "reserved"],
    ["constructor", "reserved"],
    ["__proto__", "invalid"],
    ["Website", "invalid"],
    ["9lives", "invalid"],
    ["a", "invalid"],
    ["a".repeat(PROFILE_FIELD_LIMITS.keyMaxLength + 1), "invalid"],
  ] as const)("%s → %s", (key, problem) => {
    expect(profileFieldKeyProblem(key)).toBe(problem);
  });
});
