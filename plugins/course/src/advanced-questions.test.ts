import { describe, expect, it } from "vitest";

import { checkResponse, publicQuestion } from "./api/engine";
import { draftSchema } from "./contracts";
import { mathCourse } from "./demo-math";
import { matches } from "./scoring";
import { validatePublication } from "./validation";

const [pairs, order, gaps, power, truth] = mathCourse.questions;

describe("Advanced questions", () => {
  it("publishes the sample and checks both matching columns and gap counts", () => {
    const draft = draftSchema.parse(mathCourse);
    expect(validatePublication(draft)).toEqual([]);
    draft.questions[0].labels = ["one row"];
    draft.questions[2].prompt = "Only ___";
    expect(validatePublication(draft)).toHaveLength(2);
  });
  it("returns independent option lists without sending the private key", () => {
    for (const q of [pairs, order]) {
      const shown = publicQuestion({ ...q, options: q.correct });
      expect(shown.options).toEqual([...q.correct].sort());
      expect(shown.options).not.toEqual(q.correct);
      expect(shown).not.toHaveProperty("correct");
      expect(matches(q, q.correct)).toBe(true);
      expect(matches(q, shown.options)).toBe(false);
    }
    expect(publicQuestion(pairs).labels).toEqual(pairs.labels);
    expect(publicQuestion(power)).not.toHaveProperty("labels");
  });
  it("allows incomplete matching saves but disallows duplicate pairs or unknown entries", () => {
    expect(() => checkResponse(pairs, ["0,5", "", ""])).not.toThrow();
    expect(() => checkResponse(pairs, ["0,5", "0,5", ""])).toThrow();
    expect(() =>
      checkResponse(order, ["0,2", "0,75", "2", "absent"]),
    ).toThrow();
    expect(matches(pairs, ["0,5", "", ""])).toBe(false);
  });
  it("scores each blank by position, accepts repeated answers and rejects extra values", () => {
    expect(matches(gaps, ["4", " 10 "])).toBe(true);
    expect(matches(gaps, ["10", "4"])).toBe(false);
    expect(matches({ ...gaps, correct: ["x", "x"] }, ["x", "x"])).toBe(true);
    expect(() => checkResponse(gaps, ["4", "10", "1"])).toThrow();
  });
  it("accepts only listed formula spellings and explicit boolean choices", () => {
    expect(matches(power, ["x^{3}"])).toBe(true);
    expect(matches(power, ["x*x*x"])).toBe(false);
    expect(matches(power, ["x^3", "x^{3}"])).toBe(false);
    expect(matches(truth, ["true"])).toBe(true);
    expect(matches(truth, ["false"])).toBe(false);
    expect(() => checkResponse(truth, ["yes"])).toThrow();
  });
});
