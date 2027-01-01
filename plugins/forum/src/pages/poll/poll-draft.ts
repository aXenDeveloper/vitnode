import { parseContentPublicWriteRejection } from "@vitnode/core/content";

import type {
  ForumPollDescriptor,
  ForumPollInput,
  ForumPollQuestion,
  ForumPollMode,
  ForumPollResults,
} from "@/polls/contract";

import { FORUM_POLL_ERRORS, zodForumPollInput } from "@/polls/contract";

/** A poll as its editor holds it while it is typed. */
export interface PollDraft extends QuestionDraft {
  title?: string;
  description?: string;
  opensAt?: string;
  shuffle?: boolean;
  publicVotes?: boolean;
  ranked?: boolean;
  additionalQuestions?: (QuestionDraft & { key: string })[];
  allowVoteChange: boolean;
  /** `YYYY-MM-DDTHH:mm` in the member's own time zone, or `""`. */
  closesAt: string;
  hasDeadline: boolean;
  results: ForumPollResults;
}

export interface QuestionDraft {
  /** Keeps the question's fields and fold state together as others come and go. */
  key?: string;
  optional?: boolean;
  maxChoices: number;
  mode: ForumPollMode;
  options: { id?: number; key: string; label: string }[];
  question: string;
}

let nextKey = 0;
/** A stable React key for a choice row that has no id yet. */
export const newOptionKey = () => `new-${String(++nextKey)}`;

export const emptyQuestion = (): QuestionDraft & { key: string } => ({
  key: newOptionKey(),
  maxChoices: 2,
  mode: "single",
  options: [
    { key: newOptionKey(), label: "" },
    { key: newOptionKey(), label: "" },
  ],
  question: "",
});

export const emptyPollDraft = (): PollDraft => ({
  ...emptyQuestion(),
  allowVoteChange: false,
  closesAt: "",
  hasDeadline: false,
  results: "after_vote",
});

const pad = (value: number) => String(value).padStart(2, "0");

/** An instant as a `datetime-local` value, in the browser's time zone. */
export const toLocalDateTime = (iso: string): string => {
  const date = new Date(iso);

  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** A `datetime-local` value as an ISO instant; `null` while it is empty or not a date, such as a 5-digit year. */
const toInstant = (local: string): null | string => {
  const time = Date.parse(local);

  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

const draftQuestion = (
  poll: ForumPollQuestion,
): QuestionDraft & { key: string } => ({
  ...(poll.optional && { optional: true }),
  key: `question-${String(poll.options[0]?.id)}`,
  maxChoices: poll.mode === "single" ? 2 : poll.maxChoices,
  mode: poll.mode,
  options: poll.options.map(option => ({
    id: option.id,
    key: `id-${String(option.id)}`,
    label: option.label,
  })),
  question: poll.question,
});

const questionInput = (draft: QuestionDraft) => ({
  ...(draft.optional && { optional: true }),
  maxChoices: draft.mode === "single" ? 1 : draft.maxChoices,
  mode: draft.mode,
  options: draft.options.map(option => ({
    ...(option.id === undefined ? {} : { id: option.id }),
    label: option.label,
  })),
  question: draft.question,
});

/** The saved poll, ready to edit. */
export const draftFromPoll = (poll: ForumPollDescriptor): PollDraft => ({
  title: poll.title,
  description: poll.description,
  opensAt: poll.opensAt ? toLocalDateTime(poll.opensAt) : "",
  shuffle: poll.shuffle,
  publicVotes: poll.publicVotes,
  ranked: poll.ranked,
  allowVoteChange: poll.allowVoteChange,
  closesAt: poll.closesAt ? toLocalDateTime(poll.closesAt) : "",
  hasDeadline: poll.closesAt !== null,
  ...draftQuestion(poll),
  additionalQuestions: poll.additionalQuestions?.map(draftQuestion),
  results: poll.results,
});

/**
 * The draft as the API takes it. A local date and time becomes an absolute
 * instant here, in the member's own time zone, so every reader sees the same
 * deadline.
 */
export const pollInputOf = (draft: PollDraft): ForumPollInput => ({
  title: draft.title?.trim() ? draft.title.trim() : undefined,
  description: draft.description?.trim() ? draft.description.trim() : undefined,
  opensAt: draft.opensAt ? (toInstant(draft.opensAt) ?? undefined) : undefined,
  shuffle: draft.shuffle ? true : undefined,
  publicVotes: draft.publicVotes ? true : undefined,
  allowVoteChange: draft.allowVoteChange,
  closesAt: draft.hasDeadline ? toInstant(draft.closesAt) : null,
  ...questionInput(draft),
  ...(draft.ranked && {
    ranked: true,
    mode: "multiple" as const,
    maxChoices: draft.options.length,
  }),
  additionalQuestions: draft.additionalQuestions?.map(questionInput),
  results: draft.results,
});

/** The poll's questions in order; the first one lives on the draft itself. */
export const draftQuestions = (draft: PollDraft): QuestionDraft[] => [
  draft,
  ...(draft.additionalQuestions ?? []),
];

/** The draft with one of its questions changed. */
export const patchQuestion = (
  draft: PollDraft,
  index: number,
  patch: Partial<QuestionDraft>,
): PollDraft =>
  index === 0
    ? { ...draft, ...patch }
    : {
        ...draft,
        additionalQuestions: draft.additionalQuestions?.map((question, at) =>
          at === index - 1 ? { ...question, ...patch } : question,
        ),
      };

/** The draft with these questions; the first can't be skipped. */
export const withQuestions = (
  draft: PollDraft,
  [first, ...more]: QuestionDraft[],
): PollDraft => ({
  ...draft,
  ...first,
  additionalQuestions:
    more.length > 0
      ? more.map(question => ({
          ...question,
          key: question.key ?? newOptionKey(),
        }))
      : undefined,
  optional: undefined,
});

/** One question of the draft, without the poll's own settings. */
export const questionOf = ({
  key,
  maxChoices,
  mode,
  optional,
  options,
  question,
}: QuestionDraft): QuestionDraft => ({
  key,
  maxChoices,
  mode,
  optional,
  options,
  question,
});

/** New choices for a question, where "any number" keeps meaning all of them. */
export const patchOptions = (
  { maxChoices, mode, options: before }: QuestionDraft,
  options: QuestionDraft["options"],
): Partial<QuestionDraft> => ({
  maxChoices:
    mode === "multiple" && maxChoices >= before.length
      ? options.length
      : Math.min(maxChoices, options.length),
  options,
});

/** Error i18n keys by field path (`question`, `options.1`, `maxChoices`, `closesAt`). */
export type PollDraftErrors = Partial<Record<string, string>>;

/**
 * What is wrong with the draft, by the same rules as the server, keyed by
 * field. An empty object is a valid poll. `now` is the browser's clock; the
 * server checks the deadline again with its own.
 */
export const validatePollDraft = (
  draft: PollDraft,
  now = new Date(),
): PollDraftErrors => {
  const errors: PollDraftErrors = {};
  if (draft.hasDeadline) {
    const closesAt = toInstant(draft.closesAt);
    if (closesAt === null || Date.parse(closesAt) <= now.getTime()) {
      errors.closesAt = FORUM_POLL_ERRORS.closesAtPast;
    }
  }
  if (draft.opensAt) {
    const start = toInstant(draft.opensAt);
    if (!start) errors.opensAt = FORUM_POLL_ERRORS.invalidStart;
    else if (
      draft.hasDeadline &&
      Date.parse(start) >= Date.parse(draft.closesAt)
    ) {
      errors.closesAt = FORUM_POLL_ERRORS.deadlineBeforeStart;
    }
  }
  const parsed = zodForumPollInput.safeParse(
    pollInputOf({ ...draft, hasDeadline: false }),
  );
  if (parsed.success) return errors;

  for (const issue of parsed.error.issues) {
    const key = pollErrorKeyOf(issue.path.map(String).join("."));
    errors[key] ??= issue.message;
  }

  return errors;
};

/** Server issue fields (`poll.options.1.label`) as the editor's error keys. */
export const pollErrorKeyOf = (field: null | string): string => {
  if (!field) return "poll";
  const path = field.replace(/^poll\./, "");
  return path.replace(/\.label$/, "") || "poll";
};

/** The poll's problems in a refused content write, such as a filtered word; empty when it names none. */
export const pollErrorsOfRejection = async (
  res: Response,
): Promise<PollDraftErrors> => {
  const rejection = parseContentPublicWriteRejection(
    await res
      .clone()
      .json()
      .catch(() => null),
  );

  return Object.fromEntries(
    (rejection?.issues ?? [])
      .filter(issue => issue.field?.startsWith("poll") ?? false)
      .map(issue => [pollErrorKeyOf(issue.field), issue.code]),
  );
};

/** The errors of one question, keyed as if it were the only one. */
export const questionErrors = (
  errors: PollDraftErrors,
  index: number,
): PollDraftErrors => {
  const path = `additionalQuestions.${String(index - 1)}.`;

  return Object.fromEntries(
    Object.entries(errors).flatMap(([key, message]) => {
      if (index > 0) {
        return key.startsWith(path) ? [[key.slice(path.length), message]] : [];
      }

      return /^(?:question$|options|maxChoices$|optional$|ranked$)/.test(key)
        ? [[key, message]]
        : [];
    }),
  );
};

/** Whether the editor sums up its settings in a line, being unlike a new poll's. */
export const hasChangedSettings = (draft: PollDraft): boolean =>
  (draft.hasDeadline && !!draft.closesAt) ||
  !!draft.opensAt ||
  draft.results !== "after_vote" ||
  draft.allowVoteChange ||
  !!draft.publicVotes ||
  !!draft.shuffle;
