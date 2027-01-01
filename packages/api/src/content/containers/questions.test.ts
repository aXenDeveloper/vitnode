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

  const bug = {
    id: "bug",
    name: "Bug report",
    description: "",
    fields: [{ ...number, id: "steps", type: "paragraph" }],
  };
  const idea = {
    id: "idea",
    name: "Feature request",
    description: "",
    fields: [{ ...choices, id: "mobile", type: "switch" }],
  };
  const templates = JSON.stringify({
    fields: [number],
    templates: [bug, idea],
  });

  it("accepts shared and selected fields including an off switch", () => {
    expect(
      validAnswers(
        templates,
        JSON.stringify({
          _template: "idea",
          hours: "1",
          mobile: "no",
        }),
      ),
    ).toBe(true);
    expect(
      validAnswers(
        templates,
        JSON.stringify({
          _template: "bug",
          hours: "0",
          steps: "Open the page",
        }),
      ),
    ).toBe(true);
  });

  it.each([
    { hours: "1" },
    { _template: "unknown", hours: "1" },
    { _template: "bug", hours: "1" },
    { _template: "bug", steps: "Open the page" },
    { _template: "idea", hours: "1", steps: "Other form" },
    { _template: "idea", hours: "1", mobile: "maybe" },
  ])("rejects incomplete or mismatched template answers %j", answers => {
    expect(validAnswers(templates, JSON.stringify(answers))).toBe(false);
  });

  it.each([
    { ...idea, id: bug.id },
    { ...idea, name: " BUG REPORT " },
    { ...idea, fields: bug.fields },
    { ...idea, fields: [number] },
  ])("rejects ambiguous templates %j", other => {
    expect(
      validQuestions(
        JSON.stringify({
          fields: [number],
          templates: [bug, other],
        }),
      ),
    ).toBe(false);
  });
});
