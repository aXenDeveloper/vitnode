import { z } from "zod";
// Reject characters PostgreSQL JSONB cannot store. Bound the total payload as
// well as each collection to avoid multiplying per-field limits.
const plain = z.string().refine(value => !value.includes("\0"));
const id = plain.min(1).max(80);
const name = plain.max(200);
const text = plain.max(6000);
const number = z.number().int().positive().max(2147483647);
const answer = z
  .array(plain.max(4000))
  .max(20)
  .refine(
    values => values.reduce((sum, value) => sum + value.length, 0) <= 4000,
  );
export const questionSchema = z.object({
  id,
  type: z.enum(["single", "multiple", "number", "open"]),
  prompt: text,
  skill: name,
  options: z.array(name).max(20), // answer by option text
  correct: answer,
  tolerance: z.number().min(0),
  unit: name,
  hints: z.array(text).max(5),
  explanation: text,
  mistakes: z.array(z.object({ value: name, hint: text })).max(20),
});
export type Question = z.infer<typeof questionSchema>;
export const blockSchema = z.object({
  id,
  type: z.enum(["text", "formula", "example", "practice", "summary", "image"]),
  text: plain.max(50000), // plain text; image alt; formula source
  steps: z.array(text).max(50),
  questionId: plain.max(80),
  required: z.boolean(),
  url: plain.max(2000),
});
export type Block = z.infer<typeof blockSchema>;
export const itemSchema = z.object({
  id,
  title: name,
  required: z.boolean(),
  type: z.enum(["lesson", "training", "exam"]),
  blocks: z.array(blockSchema).max(100),
  questions: z
    .array(
      z.object({
        questionId: id,
        points: number.max(100),
        seconds: number.max(86400),
      }),
    )
    .max(200),
  pass: z.number().min(0).max(100),
  seconds: number.max(86400),
  maxAttempts: z.number().int().min(0).max(1000),
});
export type Item = z.infer<typeof itemSchema>;
export const draftSchema = z
  .object({
    title: name,
    description: text,
    level: name,
    locale: plain.max(20),
    minutes: number.max(100000),
    visibility: z.enum(["public", "unlisted", "private"]),
    access: z.enum(["self", "role", "manual"]),
    roleIds: z.array(number).max(100),
    sequential: z.boolean(),
    ai: z.boolean(),
    sections: z
      .array(z.object({ id, title: name, items: z.array(itemSchema).max(100) }))
      .max(100),
    questions: z.array(questionSchema).max(1000),
    reviewIds: z.array(id).max(1000),
  })
  .refine(
    value =>
      new TextEncoder().encode(JSON.stringify(value)).byteLength <=
      2 * 1024 * 1024,
  );
export type CourseDraft = z.infer<typeof draftSchema>;
const courseId = number;
const attemptId = number;
const itemId = id;
const questionId = id;
const revision = z.number().int().nonnegative().max(2147483646);
export const learnerAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("catalog") }),
  z.object({ type: z.literal("view"), courseId, itemId: itemId.optional() }),
  z.object({ type: z.literal("enroll"), courseId }),
  z.object({ type: z.literal("bookmark"), courseId, itemId, blockId: id }),
  z.object({ type: z.literal("complete"), courseId, itemId }),
  z.object({
    type: z.literal("practice"),
    courseId,
    itemId,
    questionId,
    answer,
  }),
  z.object({ type: z.literal("hint"), courseId, itemId, questionId, answer }),
  z.object({ type: z.literal("start"), courseId, itemId, requestId: id }),
  z.object({
    type: z.literal("save"),
    courseId,
    itemId,
    attemptId,
    questionId,
    answer,
    revision,
    lock: z.boolean(),
  }),
  z.object({ type: z.literal("next"), courseId, itemId, attemptId, revision }),
  z.object({
    type: z.literal("submit"),
    courseId,
    itemId,
    attemptId,
    revision,
  }),
]);
export type LearnerAction = z.infer<typeof learnerAction>;
export const adminAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("list") }),
  z.object({ type: z.literal("edit"), courseId }),
  z.object({
    type: z.literal("save"),
    courseId: courseId.optional(),
    revision,
    draft: draftSchema,
    publish: z.boolean(),
  }),
  z.object({
    type: z.literal("grant"),
    courseId,
    userId: number,
    extraSeconds: revision.max(86400),
  }),
  z.object({ type: z.literal("revoke"), courseId, userId: number }),
  z.object({
    type: z.literal("grade"),
    courseId,
    attemptId,
    questionId,
    points: revision.max(100),
    feedback: text,
    revision,
  }),
  z.object({
    type: z.literal("report"),
    courseId,
    page: number,
    version: number.optional(),
    from: plain.max(32).optional(),
    to: plain.max(32).optional(),
    csv: z.boolean(),
  }),
]);
export type AdminAction = z.infer<typeof adminAction>;
export type Card = Pick<
  CourseDraft,
  | "title"
  | "description"
  | "level"
  | "minutes"
  | "access"
  | "visibility"
  | "locale"
> & {
  id: number;
  version: number;
  enrolled: boolean;
  canEnroll: boolean;
  progress: number;
  resumeId?: string;
};
export type PublicQuestion = Pick<
  Question,
  "id" | "prompt" | "type" | "options" | "unit" | "skill" | "hints"
>;
export interface Result {
  questionId: string;
  prompt: string;
  skill: string;
  answer: string[];
  points: number | null;
  max: number;
  status: "correct" | "wrong" | "pending" | "timeout" | "skipped";
  explanation: string;
  feedback?: string;
  seconds?: number;
}
export interface History {
  id: number;
  revision: number;
  itemId: string;
  title: string;
  version: number;
  passed: boolean | null;
  score: number;
  max: number;
  finishedAt: string;
  results: Result[];
}
export interface Active {
  id: number;
  revision: number;
  index: number;
  deadline: string | null;
  waiting: boolean;
  questions: PublicQuestion[];
  answers: Record<string, string[]>;
}
export type Outline = Pick<
  Item,
  "id" | "title" | "type" | "required" | "pass" | "seconds" | "maxAttempts"
> & {
  count: number;
  locked: boolean;
  done: boolean;
  points: number;
  times: number[];
};
export interface LearnerState {
  courses: Card[];
  now: string;
  course?: Card & {
    sections: { id: string; title: string; items: Outline[] }[];
    ai: boolean;
    resumeBlockId?: string;
  };
  item?: Outline & {
    blocks: Block[];
    practice: PublicQuestion[];
    answered: string[];
  };
  active?: Active;
  /** Request processing time, excluding network transit. */
  processingMs?: number;
  /** Monotonic browser timestamp of the estimated deadline. Never sent to the server. */
  localDeadline?: number;
  /** All finished attempts for the selected assessment, before the history limit. */
  attemptSummary?: { count: number; best: number | null };
  history?: History[];
  reviews?: {
    skill: string;
    itemId: string;
    blockId: string;
    question?: PublicQuestion;
  }[];
  feedback?: { correct: boolean; message: string; explanation: string };
  hint?: string;
}
export interface Student {
  userId: number;
  name: string;
  version: number;
  progress: number;
  lastActive: string;
  extraSeconds: number;
  revoked: boolean;
  history: History[];
}
export interface AdminState {
  permissions: string[];
  courses: { id: number; title: string; revision: number; version: number }[];
  course?: {
    id: number;
    revision: number;
    version: number;
    draft: CourseDraft;
  };
  students?: Student[];
  total?: number;
  csv?: string;
}
