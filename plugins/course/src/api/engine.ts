import { HTTPException } from "hono/http-exception";

import type {
  Active,
  CourseDraft,
  History,
  Item,
  LearnerAction,
  LearnerState,
  PublicQuestion,
  Question,
  Result,
} from "@/contracts";

import { gapCount, matches } from "@/scoring";

export interface Progress {
  completed: string[];
  answered: { itemId: string; questionId: string }[];
  reviews: { skill: string; questionId: string }[];
  hints: { questionId: string; count: number }[];
  resumeId?: string;
  blockId?: string;
}

export const emptyProgress = (): Progress => ({
  completed: [],
  answered: [],
  reviews: [],
  hints: [],
});
interface ResponseRow {
  questionId: string;
  answer: string[];
  seconds?: number;
  expired?: boolean;
  grades?: { points: number; feedback: string; at: number }[];
}
/** Timestamps are server epoch milliseconds. A null deadline means a pause between questions or a closed attempt. */
export interface Work {
  requestId: string;
  revision: number;
  index: number;
  started: number;
  opened: number;
  deadline: number | null;
  finished: number | null;
  /** Stored with the attempt so all-time best scores do not require loading every answer. */
  finalScore?: number | null;
  extraSeconds: number;
  rows: ResponseRow[];
}

export type Bank = Map<string, Question>;
export const bankOf = (draft: CourseDraft): Bank =>
  new Map(draft.questions.map(q => [q.id, q]));
export const itemsOf = (draft: CourseDraft) =>
  draft.sections.flatMap(section => section.items);
export const questionOf = (bank: Bank, id: string) => {
  const q = bank.get(id);
  if (!q) throw new HTTPException(404);
  return q;
};

export const publicQuestion = (
  { id, prompt, type, options, unit, skill, hints, labels }: Question,
  practice = false,
): PublicQuestion => ({
  id,
  prompt,
  type,
  // Publishing a key in author-entered order would give away the mapping.
  options:
    type === "multiple" || type === "single"
      ? options
      : type === "matching" || type === "ordering"
        ? [...options].sort()
        : [],
  ...(type === "matching" ? { labels } : {}),
  unit: type === "number" ? unit : "",
  skill,
  hints: practice ? hints : [],
});

export const checkResponse = (q: Question, answer: string[]) => {
  if (answer.length === 0) return;
  if (q.type === "gaps") {
    if (
      answer.length !== gapCount(q.prompt) ||
      answer.some(v => v.length > 200)
    )
      throw new HTTPException(400);
    return;
  }
  if (q.type === "matching" || q.type === "ordering") {
    // Partial answers use an empty string for each unfilled match.
    const filled = q.type === "matching" ? answer.filter(Boolean) : answer;
    const valid = new Set(q.options);
    if (
      answer.length !== q.options.length ||
      new Set(filled).size !== filled.length ||
      filled.some(v => !valid.has(v))
    )
      throw new HTTPException(400);
    return;
  }
  if (q.type === "boolean" && answer[0] !== "true" && answer[0] !== "false")
    throw new HTTPException(400);
  if (q.type === "formula" && (answer[0]?.length ?? 0) > 200)
    throw new HTTPException(400);
  if (q.type !== "multiple" && answer.length !== 1)
    throw new HTTPException(400);
  if (q.type !== "single" && q.type !== "multiple") return;
  const options = new Set(q.options);
  if (
    new Set(answer).size !== answer.length ||
    answer.some(value => !options.has(value))
  )
    throw new HTTPException(400);
};

export const startedWork = (
  item: Item,
  now: number,
  extraSeconds: number,
  requestId: string,
): Work => ({
  requestId,
  revision: 1,
  index: 0,
  started: now,
  opened: now,
  finished: null,
  extraSeconds,
  deadline:
    now +
    1000 *
      (extraSeconds +
        (item.type === "exam" ? item.seconds : item.questions[0].seconds)),
  rows: item.questions.map(({ questionId }) => ({ questionId, answer: [] })),
});

const closeQuestion = (
  work: Work,
  item: Item,
  now: number,
  expired: boolean,
  finish: boolean,
) => {
  const closedAt = Math.min(now, work.deadline ?? now);
  if (item.type === "training" && work.deadline !== null) {
    const current = work.rows[work.index];
    current.seconds = Math.floor((closedAt - work.opened) / 1000);
    current.expired = expired;
  }
  if (item.type === "exam" && expired)
    for (const row of work.rows) row.expired = true;
  if (finish || item.type === "exam" || work.index === work.rows.length - 1)
    work.finished = closedAt;
  work.deadline = null;
  work.revision++;
};

/** Expiry precedes optimistic concurrency checks. A late save cannot change the last accepted answer. */
export const expire = (work: Work, item: Item, now: number) => {
  if (work.deadline === null || now < work.deadline) return false;
  closeQuestion(work, item, now, true, false);
  return true;
};

type Write = Extract<LearnerAction, { type: "save" | "submit" | "next" }>;
export const advance = (
  work: Work,
  item: Item,
  bank: Bank,
  action: Write,
  now: number,
) => {
  if (
    expire(work, item, now) ||
    work.finished !== null ||
    work.revision !== action.revision
  )
    return;
  if (action.type === "submit") {
    closeQuestion(work, item, now, false, true);
  } else if (action.type === "next") {
    if (
      item.type !== "training" ||
      work.deadline !== null ||
      !work.rows[work.index + 1]
    )
      throw new HTTPException(409);
    work.index++;
    work.opened = now;
    work.deadline =
      now + (item.questions[work.index].seconds + work.extraSeconds) * 1000;
    work.revision++;
  } else {
    const row = work.rows.find(r => r.questionId === action.questionId);
    if (
      work.deadline === null ||
      !row ||
      (item.type === "training" && work.rows[work.index] !== row)
    )
      throw new HTTPException(409);
    checkResponse(questionOf(bank, row.questionId), action.answer);
    row.answer = action.answer;
    if (item.type === "training" && action.lock)
      closeQuestion(work, item, now, false, false);
    else work.revision++;
  }
};

/** In training the next question is delivered only when its timer starts. */
export const activeOf = (
  work: Work,
  item: Item,
  bank: Bank,
  id: number,
): Active => {
  const rows = item.type === "exam" ? work.rows : [work.rows[work.index]];
  return {
    id,
    index: work.index,
    revision: work.revision,
    deadline:
      work.deadline === null ? null : new Date(work.deadline).toISOString(),
    waiting: work.deadline === null,
    answers: Object.fromEntries(rows.map(row => [row.questionId, row.answer])),
    questions: rows.map(row =>
      publicQuestion(questionOf(bank, row.questionId)),
    ),
  };
};

export const historyOf = (
  work: Work,
  item: Item,
  bank: Bank,
  id: number,
  version: number,
): History => {
  if (work.finished === null) throw new HTTPException(409);
  const results = work.rows.map((row, index): Result => {
    const q = questionOf(bank, row.questionId);
    const max = item.questions[index].points;
    const blank = !row.answer.some(v => v.trim().length);
    const grade = row.grades?.at(-1);
    const points = blank
      ? 0
      : q.type === "open"
        ? (grade?.points ?? null)
        : matches(q, row.answer)
          ? max
          : 0;
    return {
      questionId: q.id,
      prompt: q.prompt,
      skill: q.skill,
      answer: row.answer,
      points,
      max,
      status: blank
        ? row.expired
          ? "timeout"
          : "skipped"
        : points === null
          ? "pending"
          : points === max
            ? "correct"
            : "wrong",
      explanation: q.explanation,
      feedback: grade?.feedback,
      seconds: row.seconds,
    };
  });
  const score = results.reduce((a, r) => a + (r.points ?? 0), 0);
  const max = results.reduce((a, r) => a + r.max, 0);
  return {
    id,
    revision: work.revision,
    itemId: item.id,
    title: item.title,
    version,
    score,
    max,
    finishedAt: new Date(work.finished).toISOString(),
    results,
    passed: results.some(r => r.points === null)
      ? null
      : 100 * score >= max * item.pass,
  };
};

export const requiredProgress = (items: Item[], p: Progress) => {
  const required = items.filter(i => i.required);
  const list = required.length ? required : items;
  const done = new Set(p.completed);
  return list.length
    ? Math.floor((100 * list.filter(i => done.has(i.id)).length) / list.length)
    : 0;
};

export const complete = (progress: Progress, id: string) => {
  if (!progress.completed.includes(id)) progress.completed.push(id);
};

export const addReview = (
  progress: Progress,
  questionId: string,
  skill: string,
) => {
  if (!progress.reviews.some(r => r.skill === skill))
    progress.reviews.push({ questionId, skill });
};

export const nextRequiredIndex = (items: Item[], p: Progress) => {
  const done = new Set(p.completed);
  return items.findIndex(item => item.required && !done.has(item.id));
};

export const recordResult = (p: Progress, result: History, items: Item[]) => {
  if (result.passed) {
    complete(p, result.itemId);
    if (p.resumeId === result.itemId) {
      p.resumeId = items[nextRequiredIndex(items, p)]?.id;
      p.blockId = undefined;
    }
  }
  for (const r of result.results)
    if (r.status !== "correct" && r.status !== "pending")
      addReview(p, r.questionId, r.skill);
};

/** Use a practice variant or an existing lesson question. Never source exercises from a test. */
export const reviewsOf = (
  draft: CourseDraft,
  bank: Bank,
  items: Item[],
  p: Progress,
): NonNullable<LearnerState["reviews"]> => {
  // A repeated skill can occur again later in a locked lesson. Do not expose
  // its exercises or hints through the review queue before prerequisites.
  const boundary = draft.sequential ? nextRequiredIndex(items, p) : -1;
  const available = boundary < 0 ? items : items.slice(0, boundary + 1);
  const practice = available.flatMap(item =>
    item.type === "lesson"
      ? item.blocks
          .filter(b => b.type === "practice")
          .map(block => ({ item, block }))
      : [],
  );
  const lockedExercises = new Set(
    items
      .slice(available.length)
      .flatMap(i =>
        i.blocks.filter(b => b.type === "practice").map(b => b.questionId),
      ),
  );
  const variants = draft.reviewIds
    .filter(id => !lockedExercises.has(id))
    .map(id => questionOf(bank, id));
  return p.reviews.flatMap(({ questionId, skill }) => {
    const links = practice.filter(
      ({ block }) => bank.get(block.questionId)?.skill === skill,
    );
    const target = links[0];
    const item = target?.item ?? available.find(i => i.type === "lesson");
    if (!item) return [];
    const variant =
      variants.find(q => q.skill === skill && q.id !== questionId) ??
      bank.get(
        (links.find(({ block }) => block.questionId !== questionId) ?? target)
          ?.block.questionId ?? "",
      );
    return [
      {
        skill,
        itemId: item.id,
        blockId: target?.block.id ?? item.blocks[0]?.id ?? "",
        question: variant ? publicQuestion(variant, true) : undefined,
      },
    ];
  });
};
