import { HTTPException } from "hono/http-exception";

import type {
  CourseDraft,
  Item,
  LearnerAction,
  LearnerState,
  Outline,
} from "@/contracts";

import { matches } from "@/scoring";

import type { Bank, Progress } from "./engine";

import {
  addReview,
  checkResponse,
  complete,
  publicQuestion,
  questionOf,
  reviewsOf,
} from "./engine";

export const outlineOf = (
  draft: CourseDraft,
  progress: Progress,
  extraSeconds: number,
  authorized: boolean,
  activeItemId?: string,
) => {
  const done = new Set(progress.completed);
  let locked = !authorized;
  return draft.sections.map(section => ({
    id: section.id,
    title: section.title,
    items: section.items.map(
      ({
        id,
        title,
        type,
        required,
        questions,
        pass,
        seconds,
        maxAttempts,
      }): Outline => {
        const item = {
          id,
          title,
          type,
          required,
          pass,
          seconds: seconds + extraSeconds,
          maxAttempts,
          locked: activeItemId ? id !== activeItemId : locked,
          done: done.has(id),
          count: questions.length,
          points: questions.reduce((sum, q) => sum + q.points, 0),
          times: questions.map(q => q.seconds + extraSeconds),
        };
        if (draft.sequential && required && !item.done) locked = true;
        return item;
      },
    ),
  }));
};

export const lessonView = (
  outline: Outline,
  item: Item,
  bank: Bank,
  p: Progress,
): LearnerState["item"] => {
  const blocks = item.type === "lesson" ? item.blocks : [];
  return {
    ...outline,
    blocks,
    practice: blocks
      .filter(b => b.type === "practice")
      .map(b => publicQuestion(questionOf(bank, b.questionId), true)),
    answered: p.answered
      .filter(a => a.itemId === item.id)
      .map(a => a.questionId),
  };
};

export const finishLesson = (item: Item, p: Progress) => {
  if (
    item.type !== "lesson" ||
    item.blocks.some(
      b =>
        b.type === "practice" &&
        b.required &&
        !p.answered.some(
          a => a.itemId === item.id && a.questionId === b.questionId,
        ),
    )
  )
    throw new HTTPException(400);
  complete(p, item.id);
};

type Practice = Extract<LearnerAction, { type: "practice" | "hint" }>;
export const practice = (
  draft: CourseDraft,
  bank: Bank,
  items: Item[],
  item: Item,
  p: Progress,
  action: Practice,
) => {
  const { questionId, answer } = action;
  if (item.type !== "lesson") throw new HTTPException(403);
  const inLesson = item.blocks.some(
    b => b.type === "practice" && b.questionId === questionId,
  );
  if (
    !inLesson &&
    !reviewsOf(draft, bank, items, p).some(
      r => r.itemId === item.id && r.question?.id === questionId,
    )
  )
    throw new HTTPException(403);
  const q = questionOf(bank, questionId);
  checkResponse(q, answer);
  if (action.type === "hint") {
    if (!draft.ai) throw new HTTPException(403);
    const used = p.hints.find(row => row.questionId === questionId);
    if (!used) p.hints.push({ questionId, count: 1 });
    else if (used.count >= 3) throw new HTTPException(429);
    else used.count++;
    return { question: q };
  }
  if (!answer.some(a => a.trim())) throw new HTTPException(400);
  if (
    inLesson &&
    !p.answered.some(a => a.itemId === item.id && a.questionId === questionId)
  )
    p.answered.push({ itemId: item.id, questionId });
  const correct = matches(q, answer);
  if (!correct) addReview(p, q.id, q.skill);
  else if (!p.hints.some(h => h.questionId === q.id)) {
    p.reviews = p.reviews.filter(
      r => r.skill !== q.skill || r.questionId === q.id,
    );
  }
  const message = correct
    ? ""
    : (q.mistakes.find(
        m => answer.length === 1 && m.value.trim() === answer[0].trim(),
      )?.hint ??
      q.hints[0] ??
      "");
  return { feedback: { correct, message, explanation: q.explanation } };
};
