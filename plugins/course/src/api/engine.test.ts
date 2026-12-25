import { describe, expect, it } from "vitest";

import type { CourseDraft, Item, LearnerAction, Question } from "@/contracts";

import { matches } from "@/scoring";

import { accessTo } from "./access";
import {
  activeOf,
  advance,
  emptyProgress,
  expire,
  historyOf,
  recordResult,
  requiredProgress,
  reviewsOf,
  startedWork,
} from "./engine";
import { finishLesson, outlineOf, practice } from "./lesson";
import { staffAccess } from "./permissions";
import { csvOf } from "./report";

const numeric: Question = {
  id: "price",
  type: "number",
  prompt: "80% of 240",
  skill: "discounts",
  correct: ["192"],
  unit: "PLN",
  options: [],
  explanation: "Subtract the discount",
  hints: ["Find the discount"],
  mistakes: [{ value: "48", hint: "Find the final price" }],
  tolerance: 0,
};
const choice: Question = {
  ...numeric,
  id: "choice",
  type: "single",
  options: ["15", "25"],
  correct: ["25"],
};
const open: Question = { ...numeric, id: "reason", type: "open", correct: [] };
const variant: Question = {
  ...numeric,
  id: "again",
  prompt: "80% of 100",
  correct: ["80"],
};
const bank = new Map([numeric, choice, open, variant].map(q => [q.id, q]));
const training: Item = {
  id: "speed",
  title: "Speed",
  type: "training",
  required: true,
  maxAttempts: 2,
  pass: 70,
  seconds: 90,
  blocks: [],
  questions: [
    { questionId: "price", points: 2, seconds: 30 },
    { questionId: "choice", points: 1, seconds: 15 },
  ],
};
const exam: Item = {
  ...training,
  type: "exam",
  questions: [
    ...training.questions,
    { questionId: "reason", points: 3, seconds: 15 },
  ],
};
const save: Extract<LearnerAction, { type: "save" }> = {
  type: "save",
  courseId: 1,
  itemId: "speed",
  attemptId: 1,
  questionId: "price",
  revision: 1,
  answer: ["192"],
  lock: false,
};
const lesson: Item = {
  ...training,
  type: "lesson",
  id: "lesson",
  questions: [],
  blocks: [
    {
      id: "sample",
      type: "practice",
      text: "",
      questionId: "price",
      steps: [],
      required: true,
      url: "",
    },
  ],
};
const draft: CourseDraft = {
  title: "Math",
  description: "",
  minutes: 5,
  level: "",
  locale: "pl",
  visibility: "private",
  access: "role",
  roleIds: [7],
  sequential: true,
  ai: true,
  sections: [{ id: "part", title: "Lesson", items: [lesson, training] }],
  reviewIds: ["again"],
  questions: [...bank.values()],
};

describe("learner grants", () => {
  it("hides private courses without a role, honors secondary roles, and prioritizes revocation", () => {
    const member = { id: 1, roles: [5, 7] };
    expect(accessTo(draft, null).visible).toBe(false);
    expect(accessTo(draft, { id: 1, roles: [5] }).visible).toBe(false);
    expect(accessTo(draft, member).canEnroll).toBe(true);
    expect(accessTo(draft, member, { assigned: true, revoked: true })).toEqual({
      visible: false,
      canEnroll: false,
      enrolled: false,
    });
    expect(
      accessTo({ ...draft, access: "manual" }, member, {
        assigned: true,
        revoked: false,
      }).enrolled,
    ).toBe(true);
  });
  it("isolates staff authoring, enrollment, marking and export rights", () => {
    const report = {
      type: "report",
      courseId: 2,
      page: 1,
      csv: false,
    } as const;
    expect(staffAccess(["manage"], report).granted).toBe(false);
    expect(staffAccess(["manage", "enroll"], report)).toEqual({
      all: false,
      grades: false,
      granted: true,
    });
    expect(staffAccess(["manage", "grade"], report).grades).toBe(true);
    expect(
      staffAccess(["manage", "all", "grade", "export"], {
        ...report,
        csv: true,
      }).granted,
    ).toBe(false);
    expect(
      staffAccess(["manage", "all", "reports", "export"], {
        ...report,
        csv: true,
      }),
    ).toEqual({ all: true, granted: true, grades: true });
    expect(staffAccess(["grade", "reports", "export"], report).granted).toBe(
      false,
    );
  });
});

describe("server-owned timers", () => {
  it("retains the last pre-deadline save, closes at the boundary and defers the next timer", () => {
    const work = startedWork(training, 0, 5, "start");
    const visible = activeOf(work, training, bank, 1);
    expect(visible.questions).toHaveLength(1);
    expect(visible.questions[0]).not.toHaveProperty("correct");
    expect(visible.questions[0].hints).toEqual([]);
    expect(visible.questions[0]).not.toHaveProperty("explanation");
    advance(work, training, bank, save, 34999);
    advance(
      work,
      training,
      bank,
      { ...save, revision: 2, answer: ["0"] },
      35000,
    );
    expect(work.rows[0].answer).toEqual(["192"]);
    expect(work.deadline).toBeNull();
    expect(work.finished).toBeNull();
    advance(
      work,
      training,
      bank,
      { ...save, type: "next", revision: 3 },
      61000,
    );
    expect(work.deadline).toBe(81000);
    expect(expire(work, training, 85000)).toBe(true);
    expect(expire(work, training, 86000)).toBe(false);
    const history = historyOf(work, training, bank, 1, 1);
    expect(history.results.map(r => r.status)).toEqual(["correct", "timeout"]);
    expect(history.score).toBe(2);
    expect(history.passed).toBe(false);
  });
  it("rejects a future question, ignores stale revisions and closes a deliberate skip separately", () => {
    const work = startedWork(training, 0, 0, "start");
    expect(() =>
      advance(
        work,
        training,
        bank,
        { ...save, questionId: "choice", answer: ["25"] },
        1,
      ),
    ).toThrow();
    advance(work, training, bank, { ...save, lock: true, answer: [] }, 2);
    advance(work, training, bank, save, 3);
    expect(work.revision).toBe(2);
    advance(work, training, bank, { ...save, type: "submit", revision: 2 }, 4);
    expect(
      historyOf(work, training, bank, 1, 1).results.map(r => r.status),
    ).toEqual(["skipped", "skipped"]);
  });
  it("keeps a single exam deadline and marks a written response as awaiting human review", () => {
    const work = startedWork(exam, 0, 10, "start");
    advance(
      work,
      exam,
      bank,
      { ...save, questionId: "reason", answer: ["A reduction by one fifth"] },
      1000,
    );
    advance(work, exam, bank, { ...save, revision: 2 }, 4000);
    expect(work.deadline).toBe(100000);
    expire(work, exam, 110000);
    expect(historyOf(work, exam, bank, 1, 1).passed).toBeNull();
    work.rows[2].grades = [{ points: 3, feedback: "Good", at: 120000 }];
    const result = historyOf(work, exam, bank, 1, 1);
    expect(result.passed).toBe(true);
    expect(result.score).toBe(5);
    const p = emptyProgress();
    p.resumeId = exam.id;
    recordResult(p, result, [exam, lesson]);
    expect(p.resumeId).toBe(lesson.id);
    recordResult(p, { ...result, passed: false }, [exam, lesson]);
    expect(p.completed).toEqual(["speed"]);
  });
});

describe("practice", () => {
  it("requires a real interaction and follows mistakes with a different exercise", () => {
    const p = emptyProgress();
    const items = [lesson, training];
    const action = {
      type: "practice",
      courseId: 1,
      itemId: lesson.id,
      questionId: "price",
      answer: ["48"],
    } as const;
    expect(() => finishLesson(lesson, p)).toThrow();
    expect(outlineOf(draft, p, 0, true)[0].items[1].locked).toBe(true);
    expect(
      practice(draft, bank, items, lesson, p, { ...action, answer: ["48"] })
        .feedback?.message,
    ).toBe("Find the final price");
    finishLesson(lesson, p);
    expect(requiredProgress(items, p)).toBe(50);
    expect(outlineOf(draft, p, 0, true)[0].items[1].locked).toBe(false);
    expect(reviewsOf(draft, bank, items, p)[0].question?.id).toBe("again");
    practice(draft, bank, items, lesson, p, {
      ...action,
      questionId: "again",
      answer: ["80"],
    });
    expect(p.reviews).toEqual([]);
  });
  it("refuses arbitrary bank IDs and caps hints on an authorized exercise", () => {
    const p = emptyProgress();
    const hint = () =>
      practice(draft, bank, [lesson], lesson, p, {
        type: "hint",
        courseId: 1,
        itemId: "lesson",
        questionId: "price",
        answer: [],
      });
    expect(() =>
      practice(draft, bank, [lesson], lesson, p, {
        type: "practice",
        courseId: 1,
        itemId: "lesson",
        questionId: "choice",
        answer: ["25"],
      }),
    ).toThrow();
    hint();
    hint();
    hint();
    expect(hint).toThrow();
  });
  it.each([
    ["0,5", true],
    [".5", true],
    ["0.5000", true],
    ["1/2", false],
    ["0x1", false],
    ["", false],
    ["Infinity", false],
  ])("decimal %s", (raw, expected) => {
    expect(matches({ ...numeric, correct: ["0.5"] }, [raw])).toBe(expected);
  });
  it("grades exact sets without duplicate choices", () => {
    const many: Question = {
      ...choice,
      type: "multiple",
      correct: ["15", "25"],
    };
    expect(matches(many, ["25", "15"])).toBe(true);
    expect(matches(many, ["25", "25"])).toBe(false);
  });
  it("escapes spreadsheet formula prefixes, quotes and line breaks in names", () => {
    expect(
      csvOf([
        {
          userId: 1,
          name: ' =sum("a")\nB',
          progress: 0,
          lastActive: "",
          version: 1,
          extraSeconds: 0,
          revoked: false,
          history: [],
        },
      ]),
    ).toContain(`"' =sum(""a"")\nB"`);
  });
});

describe("publication boundaries", () => {
  it("hides other activities during an assessment and never exposes a locked practice variant", () => {
    const locked = {
      ...lesson,
      id: "locked",
      blocks: [{ ...lesson.blocks[0], id: "later", questionId: "again" }],
    };
    const p = emptyProgress();
    p.reviews = [{ questionId: "price", skill: "discounts" }];
    const items = [lesson, training, locked];
    const sections = outlineOf(draft, p, 0, true, training.id);
    expect(sections[0].items.map(i => i.locked)).toEqual([true, false]);
    expect(reviewsOf(draft, bank, items, p)[0].question?.id).toBe("price");
  });
  it("enforces aggregate limits in addition to the per-field limits", async () => {
    const { learnerAction, draftSchema } = await import("@/contracts");
    expect(
      learnerAction.safeParse({
        ...save,
        answer: ["a".repeat(2001), "b".repeat(2000)],
      }).success,
    ).toBe(false);
    expect(learnerAction.safeParse({ ...save, answer: ["a\0b"] }).success).toBe(
      false,
    );
    const blocks = Array.from({ length: 50 }, () => ({
      ...lesson.blocks[0],
      text: "a".repeat(50_000),
    }));
    expect(
      draftSchema.safeParse({
        ...draft,
        sections: [
          { id: "s", title: "Lesson", items: [{ ...lesson, blocks }] },
        ],
      }).success,
    ).toBe(false);
  });
});
