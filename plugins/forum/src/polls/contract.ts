import { z } from "zod";

import {
  FORUM_POLL_LIMITS,
  FORUM_POLL_MODES,
  FORUM_POLL_RESULTS,
  FORUM_POLL_VOTE_BLOCKS,
  pollQuestions,
  zodForumPollState,
} from "./read-contract";

export * from "./read-contract";

// Browser-safe: the composer, the topic page and the API all read these.

/**
 * The text a label is compared by: trimmed, inner whitespace collapsed,
 * Unicode-normalized and case-folded. "Yes", " yes " and "YES" are one
 * choice.
 */
export const normalizePollLabel = (label: string): string =>
  label.normalize("NFKC").trim().replaceAll(/\s+/gu, " ").toLocaleLowerCase();

/** Validation messages, as i18n keys under `@vitnode/forum.polls.errors`. */
export const FORUM_POLL_ERRORS = {
  closesAtPast: "closes_at_past",
  deadlineBeforeStart: "deadline_before_start",
  duplicateOption: "duplicate_option",
  firstRequired: "first_required",
  invalidRanking: "invalid_ranking",
  invalidStart: "invalid_start",
  maxChoices: "max_choices",
  optionEmpty: "option_empty",
  optionTooLong: "option_too_long",
  optionsMax: "options_max",
  optionsMin: "options_min",
  questionEmpty: "question_empty",
  questionTooLong: "question_too_long",
} as const;

const zodQuestion = z
  .string()
  .trim()
  .min(1, FORUM_POLL_ERRORS.questionEmpty)
  .max(FORUM_POLL_LIMITS.questionMax, FORUM_POLL_ERRORS.questionTooLong);

const zodOptionLabel = z
  .string()
  .trim()
  .min(1, FORUM_POLL_ERRORS.optionEmpty)
  .max(FORUM_POLL_LIMITS.optionMax, FORUM_POLL_ERRORS.optionTooLong);

/** One choice as the editor sends it: an existing one keeps its `id`. */
export const zodForumPollOptionInput = z.object({
  id: z.number().int().positive().optional(),
  label: zodOptionLabel,
});

/**
 * One question as its author writes it. `maxChoices` is `1` for a
 * single-choice question and 2 through the number of choices for a
 * multiple-choice one.
 */
const questionFields = z
  .object({
    question: zodQuestion,
    optional: z.boolean().optional(),
    options: z
      .array(zodForumPollOptionInput)
      .min(FORUM_POLL_LIMITS.optionsMin, FORUM_POLL_ERRORS.optionsMin)
      .max(FORUM_POLL_LIMITS.optionsMax, FORUM_POLL_ERRORS.optionsMax),
    mode: z.enum(FORUM_POLL_MODES),
    maxChoices: z.number().int().min(1).max(FORUM_POLL_LIMITS.optionsMax),
  })
  .superRefine((poll, ctx) => {
    const seen = new Map<string, number>();
    poll.options.forEach((option, index) => {
      const key = normalizePollLabel(option.label);
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: FORUM_POLL_ERRORS.duplicateOption,
          path: ["options", index, "label"],
        });
      }
      seen.set(key, index);
    });

    const valid =
      poll.mode === "single"
        ? poll.maxChoices === 1
        : poll.maxChoices >= 2 && poll.maxChoices <= poll.options.length;
    if (!valid) {
      ctx.addIssue({
        code: "custom",
        message: FORUM_POLL_ERRORS.maxChoices,
        path: ["maxChoices"],
      });
    }
  });

/**
 * A poll as its author writes it. The first question lives on the poll itself
 * and later ones follow in `additionalQuestions`, each with its own selection
 * rule; option IDs are unique poll-wide. `closesAt` is an absolute ISO
 * instant, or `null` for no deadline; whether it is in the future is checked
 * by the server against its own clock.
 */
export const zodForumPollInput = questionFields
  .safeExtend({
    title: z.string().trim().min(1).max(FORUM_POLL_LIMITS.titleMax).optional(),
    description: z
      .string()
      .trim()
      .min(1)
      .max(FORUM_POLL_LIMITS.descriptionMax)
      .optional(),
    opensAt: z.iso.datetime({ offset: true }).optional(),
    shuffle: z.boolean().optional(),
    publicVotes: z.boolean().optional(),
    ranked: z.boolean().optional(),
    additionalQuestions: z
      .array(questionFields)
      .max(FORUM_POLL_LIMITS.questionsMax - 1)
      .optional(),
    allowVoteChange: z.boolean().default(false),
    results: z.enum(FORUM_POLL_RESULTS).default("after_vote"),
    closesAt: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .superRefine((poll, ctx) => {
    if (
      poll.ranked &&
      (poll.additionalQuestions?.length ||
        poll.mode !== "multiple" ||
        poll.maxChoices !== poll.options.length ||
        poll.publicVotes)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["ranked"],
        message: FORUM_POLL_ERRORS.invalidRanking,
      });
    }
    if (poll.optional) {
      ctx.addIssue({
        code: "custom",
        path: ["optional"],
        message: FORUM_POLL_ERRORS.firstRequired,
      });
    }
    if (
      poll.opensAt &&
      poll.closesAt &&
      Date.parse(poll.opensAt) >= Date.parse(poll.closesAt)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["closesAt"],
        message: FORUM_POLL_ERRORS.deadlineBeforeStart,
      });
    }
    const ids = pollOptions(poll).flatMap(option =>
      option.id === undefined ? [] : [option.id],
    );
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: "custom",
        message: FORUM_POLL_ERRORS.duplicateOption,
        path: ["options"],
      });
    }
  });

type QuestionInput = z.output<typeof questionFields>;

/** Poll-wide positions keep option IDs stable and ballots flat. */
export const pollOptions = (
  poll: QuestionInput & { additionalQuestions?: QuestionInput[] },
) => pollQuestions(poll).flatMap(question => question.options);

export type ForumPollInput = z.output<typeof zodForumPollInput>;
export type ForumPollInputDraft = z.input<typeof zodForumPollInput>;

/**
 * A ballot: the complete set of chosen option ids, replacing any earlier one.
 * `expectedRevision` is the revision of the ballot the member last saw (`0`
 * for none); a stale one is a `409`.
 */
export const zodForumPollVoteInput = z.object({
  optionIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(FORUM_POLL_LIMITS.optionsMax * FORUM_POLL_LIMITS.questionsMax),
  expectedRevision: z.number().int().min(0),
  publicVoteConsent: z.boolean().optional(),
});

/**
 * Each option's share: voters choosing it over distinct voters, so a
 * multiple-choice poll's shares can add up to more than 100%. `0` with no
 * voters. Pure.
 */
export const pollOptionShare = (votes: number, voters: number): number =>
  voters === 0 ? 0 : votes / voters;

/** The highest vote count, and every option holding it; none with no votes. */
export const pollLeaders = (
  options: readonly { id: number; votes: number }[],
): number[] => {
  const top = Math.max(0, ...options.map(option => option.votes));
  if (top === 0) return [];

  return options
    .filter(option => option.votes === top)
    .map(option => option.id);
};

/**
 * The `code` of a refused poll request, also an i18n key under
 * `@vitnode/forum.polls.errors`.
 */
export const FORUM_POLL_ERROR_CODES = [
  "not_found",
  "not_allowed",
  "locked",
  "version_conflict",
  "ballot_stale",
  "ballot_duplicate",
  "ballot_size",
  "ballot_unknown_option",
  "unknown_option",
  "closes_at_past",
  "proposal_pending",
  "no_proposal",
  "polls_disabled",
  "forum_limit",
  "public_consent",
  "results_not_allowed",
  "posting_restricted",
  ...FORUM_POLL_VOTE_BLOCKS,
] as const;
export type ForumPollErrorCode = (typeof FORUM_POLL_ERROR_CODES)[number];

/** The body of a refused poll request. */
export const zodForumPollError = z.object({
  code: z.enum(FORUM_POLL_ERROR_CODES),
  /** The field an input problem is about, as a path (`poll.closesAt`). */
  field: z.string().nullable(),
});

export type ForumPollError = z.infer<typeof zodForumPollError>;

/** The poll error a refused request answered with, or `null` when its body is not one. */
export const readForumPollError = async (
  res: Response,
): Promise<ForumPollError | null> => {
  const parsed = zodForumPollError.safeParse(
    await res.json().catch(() => null),
  );

  return parsed.success ? parsed.data : null;
};

/** What an edit answers: applied now, or held for a moderator. */
export const zodForumPollEditResult = zodForumPollState.extend({
  /** `true` when the change waits for a moderator; the live poll is unchanged. */
  proposed: z.boolean(),
});
