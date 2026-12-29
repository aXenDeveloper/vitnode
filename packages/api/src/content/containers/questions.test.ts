import { describe, expect, it } from "vitest";

import { validAnswers, validQuestions } from "./questions";

describe("container questions", () => {
  const number = {
    id: "hours",
    type: "number",
    label: "Hours played",
    required: true,
  };
  const choices = {
    id: "server",
    type: "choice",
    label: "Server",
    options: "Mirage, Dust 2",
    required: false,
  };
  const config = JSON.stringify([number, choices]);
  it("accepts empty legacy forums and valid typed answers", () => {
    expect(validAnswers(null, null)).toBe(true);
    expect(
      validAnswers(config, JSON.stringify({ hours: "0", server: "Dust 2" })),
    ).toBe(true);
    expect(validAnswers(config, JSON.stringify({ hours: "3.5" }))).toBe(true);
  });
  it("rejects malformed configuration and duplicate identifiers", () => {
    expect(validQuestions(JSON.stringify([number, number]))).toBe(false);
    expect(
      validQuestions(JSON.stringify([{ ...choices, options: "A, A" }])),
    ).toBe(false);
    expect(validQuestions("not json")).toBe(false);
    expect(validQuestions(JSON.stringify([{ ...number, label: "  " }]))).toBe(
      false,
    );
  });
  it.each([
    null,
    "{",
    "[]",
    '{"hours":true}',
    '{"hours":"NaN"}',
    '{"hours":"12","server":"Unknown"}',
    '{"hours":"3","foreign":"x"}',
    '{"hours":"  "}',
  ])("rejects missing, invalid or foreign answers %s", input => {
    expect(validAnswers(config, input)).toBe(false);
  });
  it("requires affirmative consent and a real calendar date", () => {
    const fields = JSON.stringify([
      { ...number, type: "checkbox" },
      { ...choices, type: "date" },
    ]);
    expect(
      validAnswers(
        fields,
        JSON.stringify({ hours: "yes", server: "2025-02-28" }),
      ),
    ).toBe(true);
    expect(
      validAnswers(
        fields,
        JSON.stringify({ hours: "yes", server: "2025-02-29" }),
      ),
    ).toBe(false);
    expect(validAnswers(fields, JSON.stringify({ hours: "no" }))).toBe(false);
  });
});
