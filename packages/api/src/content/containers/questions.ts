import { z } from "zod";

export const MAX_QUESTIONS = 12;
export const MAX_TEMPLATES = 5;
export const TEMPLATE_KEY = "_template";
export const questionKinds = [
  "text",
  "paragraph",
  "number",
  "choice",
  "date",
  "checkbox",
  "switch",
] as const;
const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/);
export const questionSchema = z.strictObject({
  id: identifier,
  hint: z.string().max(200).optional(),
  placeholder: z.string().max(100).optional(),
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

const templateSchema = z.strictObject({
  id: identifier,
  name: z.string().max(80),
  description: z.string().max(200),
  fields: questionList,
});
const formSchema = z.strictObject({
  fields: questionList,
  templates: z.array(templateSchema).max(MAX_TEMPLATES),
});
export type QuestionForm = z.infer<typeof formSchema>;
export type QuestionTemplate = z.infer<typeof templateSchema>;

/** A legacy question list is the set of fields shared by all templates. */
export function readQuestionForm(input: unknown): QuestionForm | null {
  if (input === null || input === undefined || input === "")
    return { fields: [], templates: [] };
  if (typeof input !== "string" || input.length > 16000) return null;
  const raw = parse(input);
  const parsed = formSchema.safeParse(
    Array.isArray(raw) ? { fields: raw, templates: [] } : raw,
  );
  return parsed.success ? parsed.data : null;
}

/** Resolve only the fields belonging to the selected template and forum. */
export function questionsFor(
  form: QuestionForm,
  answers: Record<string, string>,
) {
  const selected = answerOf(answers, TEMPLATE_KEY);
  const template = form.templates.find(item => item.id === selected);
  const questions = template
    ? [...form.fields, ...template.fields]
    : form.fields;
  return { questions, template };
}

export function validQuestions(input: unknown): boolean {
  const form = readQuestionForm(input);
  if (!form) return false;
  const { fields, templates } = form;
  const names = templates.map(item => item.name.trim().toLowerCase());
  if (names.includes("") || new Set(names).size !== names.length) return false;
  if (new Set(templates.map(item => item.id)).size !== templates.length)
    return false;
  if (
    templates.some(item => item.fields.length + fields.length > MAX_QUESTIONS)
  )
    return false;
  const questions = [...fields, ...templates.flatMap(item => item.fields)];
  if (new Set(questions.map(q => q.id)).size !== questions.length) return false;
  return questions.every(q => {
    if (!q.label.trim() || (q.type === "switch" && q.required)) return false;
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
    entries.length > MAX_QUESTIONS + 1 ||
    entries.some(([, answer]) => typeof answer !== "string")
  )
    return null;
  return Object.fromEntries(entries) as Record<string, string>;
}

export function validAnswer(q: Question, value: string): boolean {
  if (value === "") return !q.required;
  if (!value.trim()) return false;
  switch (q.type) {
    case "switch":
      return value === "yes" || value === "no";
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
  const form = readQuestionForm(config);
  const values = readAnswers(input);
  if (!form || !values || !validQuestions(config)) return false;
  if (input && JSON.stringify(values) !== input) return false;
  const { questions, template } = questionsFor(form, values);
  if (form.templates.length && !template) return false;
  const allowed = new Set(questions.map(q => q.id));
  if (template) allowed.add(TEMPLATE_KEY);
  if (Object.keys(values).some(id => !allowed.has(id))) return false;
  return questions.every(q => validAnswer(q, answerOf(values, q.id)));
}
