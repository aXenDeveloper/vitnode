import { z } from "zod";

export const MAX_QUESTIONS = 12;
export const questionKinds = [
  "text",
  "paragraph",
  "number",
  "choice",
  "date",
  "checkbox",
] as const;
export const questionSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/),
  label: z.string().max(80),
  type: z.enum(questionKinds),
  required: z.boolean(),
  options: z.string().max(400).optional(),
});
export type Question = z.infer<typeof questionSchema>;

export const choicesOf = (q: Question) =>
  (q.options ?? "").split(",").map(item => item.trim());

const questionList = z.array(questionSchema).max(MAX_QUESTIONS);
const parse = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

/** Empty rows are allowed while editing. Only complete forms may be saved. */
export function readQuestions(input: unknown): Question[] | null {
  if (input === null || input === undefined || input === "") return [];
  if (typeof input !== "string" || input.length > 16000) return null;
  const parsed = questionList.safeParse(parse(input));
  return parsed.success ? parsed.data : null;
}

export function validQuestions(input: unknown): boolean {
  const questions = readQuestions(input);
  if (!questions || new Set(questions.map(q => q.id)).size !== questions.length)
    return false;
  return questions.every(q => {
    if (!q.label.trim()) return false;
    if (q.type !== "choice") return true;
    const items = choicesOf(q);
    return (
      items.length >= 2 &&
      items.length <= 20 &&
      items.every(item => item.length > 0 && item.length <= 80) &&
      new Set(items).size === items.length
    );
  });
}

export function readAnswers(input: unknown): Record<string, string> | null {
  if (input === null || input === undefined || input === "") return {};
  if (typeof input !== "string" || input.length > 32000) return null;
  const value = parse(input);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (
    entries.length > MAX_QUESTIONS ||
    entries.some(([, answer]) => typeof answer !== "string")
  )
    return null;
  return Object.fromEntries(entries) as Record<string, string>;
}

export function validAnswer(q: Question, value: string): boolean {
  if (!value.trim()) return !q.required;
  switch (q.type) {
    case "checkbox":
      return value === "yes";
    case "choice":
      return choicesOf(q).includes(value);
    case "number":
      return (
        /^-?\d+(?:\.\d+)?$/.test(value) &&
        value.length <= 24 &&
        Number.isFinite(Number(value))
      );
    case "date":
      return z.iso.date().safeParse(value).success;
    case "paragraph":
      return value.length <= 1000;
    case "text":
      return value.length <= 200 && !/[\n\r]/.test(value);
  }
}

export const answerOf = (answers: Record<string, string>, id: string) =>
  Object.hasOwn(answers, id) ? answers[id] : "";

export function validAnswers(config: unknown, input: unknown): boolean {
  const questions = readQuestions(config);
  const values = readAnswers(input);
  if (!questions || !values || !validQuestions(config)) return false;
  if (input && JSON.stringify(values) !== input) return false;
  if (Object.keys(values).some(id => !questions.some(q => q.id === id)))
    return false;
  return questions.every(q => validAnswer(q, answerOf(values, q.id)));
}
