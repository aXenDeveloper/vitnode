import { createRichTextDocumentSchema } from "@vitnode/api/content/rich-text";

import type { CourseDraft, Question } from "./contracts";

import { gapCount } from "./scoring";

const richText = createRichTextDocumentSchema({ required: true });
function validText(text: string) {
  if (!text.trim().startsWith("{")) return !!text.trim();
  try {
    return richText.safeParse(JSON.parse(text)).success;
  } catch {
    return false;
  }
}
const validId = (id: string) =>
  /^[a-zA-Z0-9_-]+$/.test(id) &&
  !Object.hasOwn(Object.prototype, id) &&
  id !== "prototype";
const uniqueIds = (rows: { id: string }[]) =>
  rows.every(row => validId(row.id)) &&
  new Set(rows.map(row => row.id)).size === rows.length;
const unique = (values: string[]) => new Set(values).size === values.length;
const validKey = (q: Question) => {
  if (q.type === "open") return true;
  if (q.type === "number") {
    const value = q.correct[0]?.trim().replace(",", ".");
    return (
      q.correct.length === 1 &&
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) &&
      Number.isFinite(Number(value))
    );
  }
  if (q.type === "boolean")
    return (
      q.correct.length === 1 &&
      (q.correct[0] === "true" || q.correct[0] === "false")
    );
  if (q.type === "gaps" || q.type === "formula") {
    return (
      q.correct.length > 0 &&
      q.correct.every(key => key.trim() && key.length <= 200) &&
      (q.type === "formula" || q.correct.length === gapCount(q.prompt))
    );
  }
  if (
    q.type === "matching" &&
    (!q.labels ||
      q.labels.length !== q.options.length ||
      !q.labels.every(label => label.trim()) ||
      !unique(q.labels.map(label => label.trim())))
  )
    return false;
  const options = new Set(q.options);
  return (
    q.options.length >= 2 &&
    q.options.every(v => v.trim().length > 0) &&
    unique(q.options.map(v => v.trim())) &&
    q.correct.length > 0 &&
    unique(q.correct) &&
    q.correct.every(v => options.has(v)) &&
    (q.type === "multiple" ||
      (q.type === "matching" || q.type === "ordering"
        ? q.correct.length === q.options.length
        : q.correct.length === 1))
  );
};

/** Called by the author preview and again by the API before creating an immutable release. */
export function validatePublication(
  draft: CourseDraft,
  locale = "en",
): string[] {
  const issues: string[] = [];
  const fail = (en: string, pl: string, where = "") =>
    issues.push(
      [where, locale.startsWith("pl") ? pl : en].filter(Boolean).join(" — "),
    );
  const items = draft.sections.flatMap(s => s.items);
  const bank = new Map(draft.questions.map(q => [q.id, q]));
  const tests = new Set(
    items.flatMap(i =>
      i.type === "lesson" ? [] : i.questions.map(q => q.questionId),
    ),
  );
  if (!draft.title.trim() || !draft.locale.trim())
    fail("Enter a course title and language.", "Wpisz tytuł i język kursu.");
  if (draft.access === "role" && !draft.roleIds.length)
    fail("Choose at least one role.", "Wybierz przynajmniej jedną rolę.");
  if (draft.access === "self" && draft.visibility === "private")
    fail(
      "Choose manual or role access for a private course.",
      "Wybierz dostęp ręczny lub według roli dla prywatnego kursu.",
    );
  if (!items.some(i => i.required))
    fail(
      "Add at least one required activity.",
      "Dodaj przynajmniej jeden wymagany element.",
    );
  if (
    !uniqueIds(draft.sections) ||
    !uniqueIds(items) ||
    !uniqueIds(draft.questions) ||
    !uniqueIds(items.flatMap(i => i.blocks))
  )
    fail(
      "Each element needs a distinct, URL-safe ID.",
      "Każdy element musi mieć odrębny identyfikator bez znaków specjalnych.",
    );
  for (const [index, section] of draft.sections.entries()) {
    if (!section.title.trim() || !section.items.length)
      fail(
        "Name the section and add an activity.",
        "Nazwij dział i dodaj element.",
        section.title || String(index + 1),
      );
  }
  for (const [index, q] of draft.questions.entries()) {
    if (!q.prompt.trim() || !q.skill.trim() || !validKey(q))
      fail(
        "Check the prompt, skill and answer key.",
        "Sprawdź treść, umiejętność i poprawne odpowiedzi.",
        q.prompt.slice(0, 60) || "#" + String(index + 1),
      );
  }
  function checkExercise(id: string, where: string) {
    const q = bank.get(id);
    if (!q || q.type === "open" || tests.has(id))
      fail(
        "Choose a self-marking exercise outside the test bank.",
        "Wybierz automatycznie oceniane ćwiczenie spoza testów.",
        where,
      );
  }
  for (const id of draft.reviewIds)
    checkExercise(id, bank.get(id)?.prompt.slice(0, 60) ?? id);
  for (const item of items) {
    if (!item.title.trim())
      fail("Enter the activity title.", "Wpisz tytuł elementu.");
    if (item.type !== "lesson") {
      const ids = item.questions.map(q => q.questionId);
      if (!ids.length || !unique(ids) || ids.some(id => !bank.has(id)))
        fail(
          "Add distinct questions from the bank.",
          "Dodaj różne pytania z banku.",
          item.title,
        );
      continue;
    }
    if (!item.blocks.length)
      fail("Add a lesson block.", "Dodaj blok lekcji.", item.title);
    for (const [index, block] of item.blocks.entries()) {
      const where = item.title + " #" + String(index + 1);
      if (block.type === "practice") {
        checkExercise(block.questionId, where);
        continue;
      }
      if (block.type === "text" ? !validText(block.text) : !block.text.trim())
        fail(
          "Add content or an image description.",
          "Uzupełnij treść lub opis ilustracji.",
          where,
        );
      if (
        block.type === "example" &&
        (!block.steps.length || block.steps.some(step => !step.trim()))
      )
        fail(
          "Complete the example steps.",
          "Uzupełnij kroki przykładu.",
          where,
        );
      if (
        block.type === "image" &&
        !/^https:\/\/[^/]/i.test(block.url) &&
        !/^\/(?![/\\])/.test(block.url)
      )
        fail(
          "Use an HTTPS image or a local path.",
          "Użyj obrazu HTTPS lub lokalnej ścieżki.",
          where,
        );
    }
  }
  return issues;
}
