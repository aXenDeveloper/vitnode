import type { Block, CourseDraft, Item, Question } from "@/contracts";

const id = () => crypto.randomUUID();

export const blankCourse = (locale: string): CourseDraft => ({
  title: "",
  description: "",
  locale,
  level: "",
  minutes: 15,
  visibility: "private",
  access: "manual",
  roleIds: [],
  sequential: false,
  ai: false,
  sections: [],
  questions: [],
  reviewIds: [],
});

export const newBlock = (type: Block["type"]): Block => ({
  id: id(),
  type,
  text: "",
  steps: [],
  questionId: "",
  url: "",
  required: type === "practice",
});

export const newItem = (type: Item["type"], template = false): Item => ({
  id: id(),
  title: "",
  type,
  required: true,
  blocks: template
    ? [newBlock("text"), newBlock("example"), newBlock("practice")]
    : [],
  questions: [],
  pass: 70,
  seconds: 1800,
  maxAttempts: 0,
});

export const copyItem = (item: Item): Item => ({
  ...item,
  id: id(),
  blocks: item.blocks.map(block => ({ ...block, id: id() })),
});

export const newQuestion = (): Question => ({
  id: id(),
  prompt: "",
  skill: "",
  type: "single",
  options: ["", ""],
  correct: [],
  unit: "",
  hints: [],
  tolerance: 0,
  explanation: "",
  mistakes: [],
});

/** Choice keys are the option texts. Renaming one must preserve which option is correct. */
export const changeOption = (
  q: Question,
  index: number,
  text: string,
): Question => {
  const old = q.options[index];
  return {
    ...q,
    options: q.options.with(index, text),
    correct: q.correct
      .map(value => (value === old ? text : value))
      .filter(Boolean),
  };
};

export const inUse = (course: CourseDraft, id: string) =>
  course.reviewIds.includes(id) ||
  course.sections.some(section =>
    section.items.some(
      item =>
        item.blocks.some(block => block.questionId === id) ||
        item.questions.some(entry => entry.questionId === id),
    ),
  );
