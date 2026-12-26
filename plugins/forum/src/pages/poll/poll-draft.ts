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
  additionalQuestions?: (QuestionDraft & { key: string })[];
  allowVoteChange: boolean;
  /** `YYYY-MM-DDTHH:mm` in the member's own time zone, or `""`. */
  closesAt: string;
  hasDeadline: boolean;
  results: ForumPollResults;
}

export interface QuestionDraft {
  maxChoices: number;
  mode: ForumPollMode;
  options: { id?: number; key: string; label: string }[];
  question: string;
}

let nextKey = 0;
/** A stable React key for a choice row that has no id yet. */
export const newOptionKey = () => `new-${String(++nextKey)}`;

export const emptyQuestion = (): QuestionDraft => ({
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

const draftQuestion = (poll: ForumPollQuestion): QuestionDraft => ({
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
  allowVoteChange: poll.allowVoteChange,
  closesAt: poll.closesAt ? toLocalDateTime(poll.closesAt) : "",
  hasDeadline: poll.closesAt !== null,
  ...draftQuestion(poll),
  additionalQuestions: poll.additionalQuestions?.map(extra => ({
    ...draftQuestion(extra),
    key: newOptionKey(),
  })),
  results: poll.results,
});

/**
 * The draft as the API takes it. A local date and time becomes an absolute
 * instant here, in the member's own time zone, so every reader sees the same
 * deadline.
 */
export const pollInputOf = (draft: PollDraft): ForumPollInput => ({
  allowVoteChange: draft.allowVoteChange,
  closesAt:
    draft.hasDeadline && draft.closesAt !== ""
      ? new Date(draft.closesAt).toISOString()
      : null,
  ...questionInput(draft),
  additionalQuestions: draft.additionalQuestions?.map(questionInput),
  results: draft.results,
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
    const closesAt = draft.closesAt === "" ? NaN : Date.parse(draft.closesAt);
    if (!Number.isFinite(closesAt) || closesAt <= now.getTime()) {
      errors.closesAt = FORUM_POLL_ERRORS.closesAtPast;
    }
  }
  const parsed = zodForumPollInput.safeParse({
    ...pollInputOf({ ...draft, hasDeadline: false }),
  });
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
