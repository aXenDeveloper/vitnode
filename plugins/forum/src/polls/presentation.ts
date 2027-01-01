import type {
  ForumPollDescriptor,
  ForumPollQuestion,
  ForumPollResultsData,
} from "./read-contract";

import { pollQuestions } from "./read-contract";

/**
 * Stable while a member changes selections, and across reloads. A closed poll
 * keeps its author's order, the one the shared HTML shows everyone.
 */
export const ballotOrder = (
  poll: ForumPollDescriptor,
  userId: number | null,
): ForumPollDescriptor => {
  if (!poll.shuffle || poll.closedAt || userId === null) return poll;
  const reorder = (question: ForumPollQuestion) => {
    let seed =
      Math.imul(userId + 1, 2654435761) ^ poll.id ^ question.options[0].id;
    const options = [...question.options];
    for (let i = options.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    return { ...question, options };
  };

  return {
    ...poll,
    ...reorder(poll),
    additionalQuestions: poll.additionalQuestions?.map(reorder),
  };
};

const cell = (value: string) => {
  const escaped = value.replaceAll('"', '""');
  const prefix = /^\s*[=+@-]/u.test(escaped) ? "'" : "";
  return `"${prefix}${escaped}"`;
};

/** The same published aggregates as the visible ballot, without member IDs. */
export const pollCsv = (
  poll: ForumPollDescriptor,
  results: ForumPollResultsData,
) => {
  const counts = new Map(
    results.options.map(option => [option.id, option.points ?? option.votes]),
  );
  return [
    poll.ranked
      ? "question,option,points,ballots"
      : "question,option,votes,ballots",
    ...pollQuestions(poll).flatMap(question =>
      question.options.map(option =>
        [
          cell(question.question),
          cell(option.label),
          counts.get(option.id) ?? 0,
          results.voters,
        ].join(","),
      ),
    ),
  ].join("\r\n");
};
