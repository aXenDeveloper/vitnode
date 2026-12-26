import { describe, expect, it } from "vitest";

import type { History, Student } from "@/contracts";

import { demoCourse } from "@/demo";

import { changeOption, copyItem, inUse, newQuestion } from "./model";
import { scores, skillSummary } from "./report";

describe("Course authoring", () => {
  it("preserves correct choices when renaming an option", () => {
    const source = {
      ...newQuestion(),
      options: ["A", "B", "C"],
      correct: ["A", "B"],
    };
    const renamed = changeOption(source, 1, "D");
    expect(renamed.options).toEqual(["A", "D", "C"]);
    expect(renamed.correct).toEqual(["A", "D"]);
    expect(source.correct).toEqual(["A", "B"]);
  });

  it("duplicates the learning activity without duplicating question records or progress IDs", () => {
    const original = demoCourse.sections[0].items[0];
    const copy = copyItem(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.blocks.map(block => block.questionId)).toEqual(
      original.blocks.map(block => block.questionId),
    );
    const ids = [...original.blocks, ...copy.blocks].map(block => block.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("protects references from any lesson, assessment or review", () => {
    expect(
      demoCourse.questions.every(question => inUse(demoCourse, question.id)),
    ).toBe(true);
    expect(inUse(demoCourse, "new")).toBe(false);
  });
});

const attempt = (id: number, passed: boolean | null, version = 1): History => ({
  id,
  revision: 1,
  itemId: "exam",
  title: "Exam",
  version,
  passed,
  score: passed ? 1 : 0,
  max: 1,
  finishedAt: new Date(id * 1000).toISOString(),
  results: [
    {
      skill: "Geometry",
      questionId: "a",
      prompt: "Area",
      answer: ["2"],
      points: passed ? 1 : 0,
      max: 1,
      explanation: "",
      status: passed === null ? "pending" : passed ? "correct" : "wrong",
    },
  ],
});

const student = (history: History[]): Student => ({
  userId: 1,
  name: "Alex",
  version: 1,
  progress: 80,
  lastActive: "",
  extraSeconds: 0,
  revoked: false,
  history,
});

describe("Course report", () => {
  it("keeps the first graded attempt for each learner and release, even in reverse order", () => {
    const students = [
      student([
        attempt(4, true, 2),
        attempt(3, true),
        attempt(2, false),
        attempt(1, null),
      ]),
      student([attempt(1, true)]),
    ];
    expect(skillSummary(students)).toEqual([
      ["Geometry", { correct: 2, count: 3 }],
    ]);
  });
  it("distinguishes no result, a prior best, and a most recent score of zero", () => {
    expect(scores(student([attempt(1, null)]))).toBeNull();
    expect(
      scores(student([attempt(2, false), attempt(1, true), attempt(3, null)])),
    ).toEqual({ best: 100, recent: 0 });
  });
});
