/**
 * How the demo writes a poll and votes in it. The polls themselves sit on
 * their topics: `poll-topics.ts` has one for each kind a member can set up.
 */
import type { ForumPollInputDraft } from "../../../plugins/forum/src/polls/contract";
import type { DemoMember } from "../types";

import { pollQuestions } from "../../../plugins/forum/src/polls/read-contract";

const DAY = 24 * 60 * 60_000;

export interface DemoPollQuestion {
  /** Most choices per vote. Unset: a single-choice question. */
  maxChoices?: number;
  /** Members may skip it. Never the first question. */
  optional?: boolean;
  options: string[];
  question: string;
}

/** A poll started with the topic, and the members who vote in it. */
export interface DemoPoll extends DemoPollQuestion {
  /** The questions after the first, on the same ballot: 4 at most. */
  additionalQuestions?: DemoPollQuestion[];
  allowVoteChange?: boolean;
  /**
   * Hours after the topic that staff close it by hand. At least 72, when the
   * last votes are in.
   */
  closedAfter?: number;
  /** Days from now it closes; a real deadline, never backdated. Unset: none. */
  closesInDays?: number;
  description?: string;
  /** Days from now it opens. Nobody can vote before, so `votes` stays empty. */
  opensInDays?: number;
  /** Shows who voted for what. Every voter agrees to it. */
  publicVotes?: boolean;
  /** Members put every choice in order. One question only, never with `publicVotes`. */
  ranked?: boolean;
  /**
   * Unset: after the member votes. `always` needs a forum with
   * `resultsBeforeVote`.
   */
  results?: "after_close" | "after_vote" | "always";
  /** Each reader gets the choices in another order. */
  shuffle?: boolean;
  title?: string;
  /**
   * Who votes, in that order, and their choices by index: one list per
   * question, empty for a skipped one. In a ranked poll, best first.
   */
  votes: Record<string, number[][]>;
}

const questionInput = ({
  maxChoices = 1,
  optional,
  options,
  question,
}: DemoPollQuestion) => ({
  maxChoices,
  mode: maxChoices > 1 ? ("multiple" as const) : ("single" as const),
  optional,
  options: options.map(label => ({ label })),
  question,
});

/** The poll as the forum's API takes it. */
export const demoPollInput = (
  poll: DemoPoll,
  now: Date,
): ForumPollInputDraft => {
  const daysFromNow = (days: number) =>
    new Date(now.getTime() + days * DAY).toISOString();

  return {
    ...questionInput(
      poll.ranked ? { ...poll, maxChoices: poll.options.length } : poll,
    ),
    additionalQuestions: poll.additionalQuestions?.map(questionInput),
    allowVoteChange: poll.allowVoteChange,
    closesAt:
      poll.closesInDays === undefined ? null : daysFromNow(poll.closesInDays),
    description: poll.description,
    opensAt:
      poll.opensInDays === undefined
        ? undefined
        : daysFromNow(poll.opensInDays),
    publicVotes: poll.publicVotes,
    ranked: poll.ranked,
    results: poll.results,
    shuffle: poll.shuffle,
    title: poll.title,
  };
};

interface PollQuestionState {
  options: { id: number }[];
}

/** Votes in the poll at `path` as `voter`, with their `picks` from the data. */
export const castDemoBallot = async ({
  path,
  picks,
  publicVotes,
  topicTitle,
  voter,
}: {
  path: string;
  picks: number[][];
  publicVotes: boolean | undefined;
  topicTitle: string;
  voter: DemoMember;
}): Promise<void> => {
  const { poll, viewer } = await voter.client.send<{
    poll:
      | null
      | (PollQuestionState & {
          additionalQuestions?: PollQuestionState[];
          version: number;
        });
    viewer: null | { ballot: null | { revision: number } };
  }>(`${path}/viewer`);
  if (!poll) throw new Error(`"${topicTitle}" has no poll to vote in.`);
  const questions = pollQuestions<PollQuestionState, typeof poll>(poll);

  await voter.client.send(`${path}/vote`, {
    body: {
      expectedRevision: viewer?.ballot?.revision ?? 0,
      optionIds: picks.flatMap((choices, question) =>
        choices.map(choice => {
          const option = questions[question]?.options[choice];
          if (!option) {
            throw new Error(
              `@${voter.handle} votes for choice ${String(choice)} of question ${String(question)} in "${topicTitle}", which does not exist.`,
            );
          }

          return option.id;
        }),
      ),
      pollVersion: poll.version,
      publicVoteConsent: publicVotes,
    },
    method: "PUT",
  });
};
