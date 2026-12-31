import type { ContentDatabase } from "@vitnode/api/content/server";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { CONTENT_PERMISSIONS } from "@vitnode/api/content";
import {
  canModerateContent,
  contentAuthorStanding,
  createContentAccess,
  isContentBaseRowPublic,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { core_users } from "@vitnode/api/database/users";
import { resolveOwnContentPolicy } from "@vitnode/api/lib/own-content-policy";
import { and, asc, count, eq, inArray, isNull, sum } from "drizzle-orm";

import type {
  ForumPollDescriptor,
  ForumPollInput,
  ForumPollResultsData,
  ForumPollViewer,
} from "@/polls/contract";

import { forum_comments } from "@/database/comments";
import {
  forum_poll_ballots,
  forum_poll_options,
  forum_poll_selections,
  forum_polls,
} from "@/database/polls";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import { pollOptions, zodForumPollInput } from "@/polls/contract";

import { loadForumPollSettings } from "./forum-settings";
import { resolvePollGrants } from "./grants";
import { pollClosedAt, resultsVisibility, voteBlockOf } from "./rules";

export type PollRow = typeof forum_polls.$inferSelect;
export type PollOptionRow = typeof forum_poll_options.$inferSelect;
type Db = ContentDatabase;

// `closedAt` comes from the content type's `close` option, which the typed
// table does not carry.
const topicColumns = topicContent.columns as Record<string, PgColumn>;

/** The topic columns a poll's rules read, from the topic row. */
export const POLL_TOPIC_COLUMNS = {
  author: topicContent.table.author,
  closedAt: topicColumns.closedAt,
  createdAt: topicContent.table.createdAt,
  forum: topicContent.table.forum,
  hiddenAt: topicContent.table.hiddenAt,
  id: topicContent.table.id,
  publishedAt: topicContent.table.publishedAt,
  status: topicContent.table.status,
} as const;

export interface PollTopic {
  /** The row is handed to the Content Engine's checks, which read it by name. */
  [column: string]: unknown;
  author: null | number;
  closedAt: Date | null;
  /** Starts the author's edit window. */
  createdAt: Date;
  forum: number;
  hiddenAt: Date | null;
  id: number;
  publishedAt: Date | null;
  status: string;
}

export const loadPollTopic = async (
  db: Db,
  topicId: number,
  lock?: "share" | "update",
): Promise<null | PollTopic> => {
  const query = db
    .select(POLL_TOPIC_COLUMNS)
    .from(topicContent.table)
    .where(eq(topicContent.table.id, topicId))
    .limit(1);
  const [row] = lock ? await query.for(lock) : await query;

  return (row as PollTopic | undefined) ?? null;
};

export const loadPoll = async (
  db: Db,
  topicId: number,
  lock = false,
): Promise<null | PollRow> => {
  const query = db
    .select()
    .from(forum_polls)
    .where(eq(forum_polls.topicId, topicId))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;

  return row ?? null;
};

export const loadPollOptions = async (
  db: Db,
  pollId: number,
): Promise<PollOptionRow[]> =>
  await db
    .select()
    .from(forum_poll_options)
    .where(eq(forum_poll_options.pollId, pollId))
    .orderBy(asc(forum_poll_options.position), asc(forum_poll_options.id));

/**
 * Which of `topicIds` have a poll every reader of the topic sees - neither
 * held nor suppressed - for list badges. One read for the whole page, and
 * the same answer for every viewer, so shared feed responses may carry it.
 */
export const loadPollTopicIds = async (
  db: Db,
  topicIds: readonly number[],
): Promise<Set<number>> => {
  if (topicIds.length === 0) return new Set();
  const rows = await db
    .select({ topicId: forum_polls.topicId })
    .from(forum_polls)
    .where(
      and(
        inArray(forum_polls.topicId, [...topicIds]),
        isNull(forum_polls.heldAt),
        isNull(forum_polls.suppressedAt),
      ),
    );

  return new Set(rows.map(row => row.topicId));
};

export const hasBallots = async (db: Db, pollId: number): Promise<boolean> => {
  const [row] = await db
    .select({ pollId: forum_poll_ballots.pollId })
    .from(forum_poll_ballots)
    .where(eq(forum_poll_ballots.pollId, pollId))
    .limit(1);

  return row !== undefined;
};

/**
 * The totals of one poll: distinct voters, every selection, and each
 * option's count - two bounded grouped reads over the poll's own rows, never
 * a voter. Options nobody chose are `0`.
 */
export const loadPollResults = async (
  db: Db,
  pollId: number,
  options: readonly { id: number }[],
  historical?: PollRow["historicalResults"],
  ranked = false,
): Promise<ForumPollResultsData> => {
  const [[voters], counts] = await Promise.all([
    db
      .select({ value: count() })
      .from(forum_poll_ballots)
      .where(eq(forum_poll_ballots.pollId, pollId)),
    db
      .select({
        optionId: forum_poll_selections.optionId,
        votes: count(),
      })
      .from(forum_poll_selections)
      .where(eq(forum_poll_selections.pollId, pollId))
      .groupBy(forum_poll_selections.optionId),
  ]);
  const scoreRows = ranked
    ? await db
        .select({
          optionId: forum_poll_selections.optionId,
          score: sum(forum_poll_selections.rankPoints),
        })
        .from(forum_poll_selections)
        .where(eq(forum_poll_selections.pollId, pollId))
        .groupBy(forum_poll_selections.optionId)
    : [];
  const scores = new Map(
    scoreRows.map(row => [row.optionId, Number(row.score)]),
  );
  const byOption = new Map(counts.map(row => [row.optionId, row.votes]));

  return {
    options: options.map((option, index) => ({
      id: option.id,
      ...(ranked && { points: scores.get(option.id) ?? 0 }),
      votes: (byOption.get(option.id) ?? 0) + (historical?.votes[index] ?? 0),
    })),
    selections:
      counts.reduce((sum, row) => sum + row.votes, 0) +
      (historical?.votes.reduce((sum, value) => sum + value, 0) ?? 0),
    voters: (voters?.value ?? 0) + (historical?.voters ?? 0),
  };
};

/** The viewer's ballot in one poll, or `null`. */
export const loadBallot = async (
  db: Db,
  pollId: number,
  userId: number,
  lock = false,
): Promise<null | { optionIds: number[]; revision: number }> => {
  const query = db
    .select({ revision: forum_poll_ballots.revision })
    .from(forum_poll_ballots)
    .where(
      and(
        eq(forum_poll_ballots.pollId, pollId),
        eq(forum_poll_ballots.userId, userId),
      ),
    )
    .limit(1);
  const [ballot] = lock ? await query.for("update") : await query;
  if (!ballot) return null;

  const selections = await db
    .select({
      optionId: forum_poll_selections.optionId,
      rankPoints: forum_poll_selections.rankPoints,
    })
    .from(forum_poll_selections)
    .where(
      and(
        eq(forum_poll_selections.pollId, pollId),
        eq(forum_poll_selections.userId, userId),
      ),
    );

  return {
    optionIds: selections
      .sort(
        (a, b) =>
          (b.rankPoints ?? 0) - (a.rankPoints ?? 0) || a.optionId - b.optionId,
      )
      .map(row => row.optionId),
    revision: ballot.revision,
  };
};

/** Writes a poll's options in order, inside the caller's transaction. */
export const insertPollOptions = async (
  tx: Db,
  pollId: number,
  options: readonly { label: string; position: number }[],
): Promise<void> => {
  if (options.length === 0) return;
  await tx
    .insert(forum_poll_options)
    .values(options.map(option => ({ ...option, pollId })));
};

const additionalSettings = (poll: ForumPollInput) => {
  if (!poll.additionalQuestions?.length) return null;
  let offset = poll.options.length;
  return poll.additionalQuestions.map(
    ({ mode, question, maxChoices, options, optional }) => {
      const group = {
        mode,
        question,
        maxChoices,
        offset,
        ...(optional && { optional }),
      };
      offset += options.length;
      return group;
    },
  );
};

/** The poll's settings as the database stores them. */
export const pollSettingsValues = (poll: ForumPollInput) => ({
  additionalQuestions: additionalSettings(poll),
  presentation:
    poll.title ||
    poll.description ||
    poll.opensAt ||
    poll.shuffle ||
    poll.publicVotes ||
    poll.ranked ||
    pollOptions(poll).some(option => option.image)
      ? {
          title: poll.title,
          description: poll.description,
          opensAt: poll.opensAt,
          shuffle: poll.shuffle,
          publicVotes: poll.publicVotes,
          ranked: poll.ranked,
          images: pollOptions(poll).map(option => option.image ?? null),
        }
      : null,
  allowVoteChange: poll.allowVoteChange,
  closesAt: poll.closesAt === null ? null : new Date(poll.closesAt),
  maxChoices: poll.mode === "single" ? 1 : poll.maxChoices,
  mode: poll.mode,
  question: poll.question,
  results: poll.results,
});

/** A new poll and its options, inside the topic's transaction. */
export const insertPoll = async (
  tx: Db,
  topicId: number,
  poll: ForumPollInput,
  /** What an older poll brings along. */
  history: Partial<
    Pick<
      PollRow,
      | "closedAt"
      | "closedById"
      | "createdAt"
      | "updatedAt"
      | "historicalResults"
    >
  > = {},
): Promise<number> => {
  const [created] = await tx
    .insert(forum_polls)
    .values({ ...pollSettingsValues(poll), ...history, topicId })
    .returning({ id: forum_polls.id });
  if (!created) throw new Error("The poll was not inserted.");
  await insertPollOptions(
    tx,
    created.id,
    pollOptions(poll).map((option, position) => ({
      label: option.label,
      position,
    })),
  );

  return created.id;
};

/**
 * The poll as every reader sees it. `closedAt` is when it stopped taking
 * ballots at `now`: closed by hand, or its deadline once that passed.
 */
export const toPollDescriptor = (
  poll: PollRow,
  options: readonly PollOptionRow[],
  locked: boolean,
  now: Date,
): ForumPollDescriptor => ({
  title: poll.presentation?.title,
  description: poll.presentation?.description,
  shuffle: poll.presentation?.shuffle,
  publicVotes: poll.presentation?.publicVotes,
  ranked: poll.presentation?.ranked,
  opensAt: poll.presentation?.opensAt,
  allowVoteChange: poll.allowVoteChange,
  closedAt: pollClosedAt(poll, now)?.toISOString() ?? null,
  closesAt: poll.closesAt?.toISOString() ?? null,
  id: poll.id,
  locked,
  maxChoices: poll.maxChoices,
  mode: poll.mode,
  options: options
    .slice(0, poll.additionalQuestions?.[0]?.offset)
    .map((option, i) => ({
      id: option.id,
      label: option.label,
      image: poll.presentation?.images?.[i] ?? undefined,
    })),
  additionalQuestions: poll.additionalQuestions?.map(
    ({ question, mode, maxChoices, offset, optional }, index) => ({
      ...(optional && { optional }),
      question,
      mode,
      maxChoices,
      options: options
        .slice(offset, poll.additionalQuestions?.[index + 1]?.offset)
        .map(({ id, label }, i) => ({
          id,
          label,
          image: poll.presentation?.images?.[offset + i] ?? undefined,
        })),
    }),
  ),
  question: poll.question,
  results: poll.results,
  topicId: poll.topicId,
  version: poll.version,
});

/** What a viewer's relation to a topic and its poll allows. */
export interface PollAccess {
  /** The viewer reviews submissions in the topic's forum (`can_approve`). */
  canApprove: boolean;
  /** The viewer moderates polls in the topic's forum (close, suppress). */
  canModerate: boolean;
  /** The viewer may read the topic: its forum's access rules, now. */
  canRead: boolean;
  isAuthor: boolean;
  /** The viewer may edit the topic as a moderator (`can_edit`). */
  isTopicModerator: boolean;
  topic: PollTopic & { isPublic: boolean };
}

/** Whether the viewer holds `permission` of `definition`'s module in the topic's forum. */
const canModerateTopic = async (
  c: Context,
  topic: PollTopic,
  permission: string,
  definition = topicContent.definition,
): Promise<boolean> => {
  if (!c.get("user")) return false;
  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    topicContent.definition,
    topic,
  );

  return await canModerateContent(c, {
    container,
    definition,
    permission,
    pluginId: manifest.id,
  });
};

/**
 * Who the viewer is to this topic: whether they may read it now (its forum
 * and every forum above it), and whether they wrote or moderate it. Read
 * from the database for this request, so a role taken away a moment ago is
 * already gone.
 */
export const resolvePollAccess = async (
  c: Context,
  topic: PollTopic,
): Promise<PollAccess> => {
  const user = c.get("user");
  const [canRead, canModerate, isTopicModerator, canApprove] =
    await Promise.all([
      createContentAccess(c).canRecord(topicContent, topic.id, "read"),
      // The moderator grant for polls (close, suppress): not a grant to vote,
      // nor to see results early or anyone's ballot.
      canModerateTopic(c, topic, "can_manage", {
        ...topicContent.definition,
        permissionModule: "polls",
      }),
      canModerateTopic(c, topic, CONTENT_PERMISSIONS.edit),
      canModerateTopic(c, topic, CONTENT_PERMISSIONS.approve),
    ]);

  return {
    canApprove,
    canModerate,
    canRead,
    isAuthor: !!user && topic.author === user.id,
    isTopicModerator,
    topic: { ...topic, isPublic: isContentBaseRowPublic(topic) },
  };
};

/**
 * Whether the viewer may see the poll at all. Nobody does without read access
 * to the topic's forum, its author and moderators included. Readers see it on
 * a public topic, unless it is suppressed or held; the author and the topic's
 * moderators also see it on a draft, hidden or held topic, as they see the
 * topic itself. A suppressed poll shows only to poll moderators.
 */
export const canSeePoll = (
  access: PollAccess,
  poll: Pick<PollRow, "heldAt" | "suppressedAt">,
): boolean => {
  if (!access.canRead) return false;
  if (poll.suppressedAt !== null) return access.canModerate;
  if (access.topic.isPublic && poll.heldAt === null) return true;

  return access.isAuthor || access.isTopicModerator || access.canModerate;
};

/** Only sites with an explicit threshold pay for these reads. */
export const eligibleVoter = async (
  c: Context,
  forumId: number,
  now: Date,
): Promise<boolean> => {
  const user = c.get("user");
  if (!user) return false;
  const { minimumDays, minimumPosts } = await loadForumPollSettings(c, forumId);
  const db = c.get("db");
  if (minimumDays) {
    const [account] = await db
      .select({ createdAt: core_users.createdAt })
      .from(core_users)
      .where(eq(core_users.id, user.id))
      .limit(1);
    if (
      !account ||
      now.getTime() - account.createdAt.getTime() < minimumDays * 86400000
    )
      return false;
  }
  if (!minimumPosts) return true;
  const topics = topicContent.table;
  const own = await db
    .select({ id: topics.id })
    .from(topics)
    .where(
      and(
        eq(topics.author, user.id),
        eq(topics.status, "published"),
        isNull(topics.hiddenAt),
      ),
    )
    .limit(minimumPosts);
  if (own.length >= minimumPosts) return true;

  const replies = await db
    .select({ id: forum_comments.id })
    .from(forum_comments)
    .innerJoin(topics, eq(topics.id, forum_comments.topic))
    .where(
      and(
        eq(forum_comments.author, user.id),
        eq(forum_comments.status, "published"),
        isNull(forum_comments.hiddenAt),
        eq(topics.status, "published"),
        isNull(topics.hiddenAt),
      ),
    )
    .limit(minimumPosts - own.length);

  return replies.length + own.length >= minimumPosts;
};

/**
 * The viewer's private state and the totals they may see. Never cached for
 * anyone else; never a voter.
 */
export const buildPollViewer = async (
  c: Context,
  {
    access,
    locked,
    now,
    options,
    poll,
  }: {
    access: PollAccess;
    locked: boolean;
    now: Date;
    options: readonly PollOptionRow[];
    poll: PollRow;
  },
): Promise<ForumPollViewer> => {
  const db = c.get("db");
  const user = c.get("user");
  const [grants, ballot] = await Promise.all([
    resolvePollGrants(c),
    user ? loadBallot(db, poll.id, user.id) : null,
  ]);
  const block = voteBlockOf({
    canVote: grants.canVote,
    hasBallot: ballot !== null,
    now,
    poll,
    signedIn: !!user,
    topic: {
      closedAt: access.topic.closedAt,
      isPublic: access.topic.isPublic && access.canRead,
    },
  });
  const voteBlock =
    block ??
    ((await eligibleVoter(c, access.topic.forum, now)) ? null : "ineligible");
  const visibility = resultsVisibility({
    hasBallot: ballot !== null,
    now,
    poll,
  });
  const showResults =
    visibility.visible &&
    access.topic.isPublic &&
    access.canRead &&
    poll.heldAt === null &&
    poll.suppressedAt === null;

  const manages =
    access.isAuthor || access.isTopicModerator || access.canModerate;
  const proposal = manages ? toPollProposal(poll) : null;

  return {
    ballot,
    canReviewProposal:
      proposal !== null &&
      access.canApprove &&
      !(
        access.isAuthor &&
        user &&
        (poll.proposalRequirement !== null ||
          (await contentAuthorStanding(c, user.id)) !== "allowed")
      ),
    held: manages && poll.heldAt !== null,
    proposal,
    suppressed: access.canModerate && poll.suppressedAt !== null,
    canClose:
      pollClosedAt(poll, now) === null &&
      (access.canModerate || (access.isAuthor && (await ownerMayClose(c)))),
    canEdit: !locked && (access.isAuthor || access.isTopicModerator),
    canModerate: access.canModerate,
    canVote: voteBlock === null,
    publicChoices:
      showResults && poll.presentation?.publicVotes && user
        ? await db
            .select({
              optionId: forum_poll_selections.optionId,
              name: core_users.name,
            })
            .from(forum_poll_selections)
            .innerJoin(
              core_users,
              eq(core_users.id, forum_poll_selections.userId),
            )
            .innerJoin(
              forum_poll_ballots,
              and(
                eq(forum_poll_ballots.userId, forum_poll_selections.userId),
                eq(forum_poll_ballots.pollId, forum_poll_selections.pollId),
                eq(forum_poll_ballots.publicConsent, true),
              ),
            )
            .innerJoin(
              forum_polls,
              and(
                eq(forum_polls.id, forum_poll_selections.pollId),
                eq(forum_polls.version, poll.version),
              ),
            )
            .where(eq(forum_poll_selections.pollId, poll.id))
            .orderBy(
              asc(forum_poll_selections.userId),
              asc(forum_poll_selections.optionId),
            )
            .limit(100)
        : undefined,
    results: showResults
      ? await loadPollResults(
          db,
          poll.id,
          options,
          poll.historicalResults,
          poll.presentation?.ranked,
        )
      : null,
    resultsHiddenUntil: showResults ? null : visibility.hiddenUntil,
    voteBlock,
  };
};

/** A held edit, as `ForumPollInput` stores it in `proposed`. */
export const toPollProposal = (
  poll: Pick<PollRow, "proposed" | "proposedAt">,
): ForumPollViewer["proposal"] => {
  if (!poll.proposed || !poll.proposedAt) return null;
  const parsed = zodForumPollInput.safeParse(poll.proposed);
  if (!parsed.success) return null;

  return {
    ...parsed.data,
    additionalQuestions: parsed.data.additionalQuestions?.map(extra => ({
      ...extra,
      options: extra.options.map(option =>
        option.image ? `${option.label} (${option.image})` : option.label,
      ),
    })),
    options: parsed.data.options.map(option =>
      option.image ? `${option.label} (${option.image})` : option.label,
    ),
    proposedAt: poll.proposedAt.toISOString(),
  };
};

/**
 * Whether the author may close their own poll: the same "Allow closing own
 * content" role setting that lets them close their own topic.
 */
export const ownerMayClose = async (c: Context): Promise<boolean> => {
  const user = c.get("user");
  if (!user) return false;
  return (await resolveOwnContentPolicy(c, user)).close;
};

/** Replaces one member's ballot with `optionIds`, inside the vote's transaction. */
export const writeBallot = async (
  tx: Db,
  {
    optionIds,
    pollId,
    previous,
    publicConsent = false,
    ranked = false,
    userId,
  }: {
    optionIds: readonly number[];
    pollId: number;
    previous: null | { revision: number };
    publicConsent?: boolean;
    ranked?: boolean;
    userId: number;
  },
): Promise<number> => {
  if (previous) {
    await tx
      .delete(forum_poll_selections)
      .where(
        and(
          eq(forum_poll_selections.pollId, pollId),
          eq(forum_poll_selections.userId, userId),
        ),
      );
    await tx
      .update(forum_poll_ballots)
      .set({
        publicConsent,
        revision: previous.revision + 1,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(forum_poll_ballots.pollId, pollId),
          eq(forum_poll_ballots.userId, userId),
        ),
      );
  } else {
    await tx
      .insert(forum_poll_ballots)
      .values({ pollId, userId, publicConsent });
  }
  await tx.insert(forum_poll_selections).values(
    optionIds.map((optionId, index) => ({
      optionId,
      pollId,
      userId,
      rankPoints: ranked ? optionIds.length - index : null,
    })),
  );

  return previous ? previous.revision + 1 : 1;
};

/** Every ballot of one member, for their data download. */
export const exportMemberBallots = async (db: Db, userId: number) => {
  const ballots = await db
    .select({
      pollId: forum_poll_ballots.pollId,
      question: forum_polls.question,
      additionalQuestions: forum_polls.additionalQuestions,
      topicId: forum_polls.topicId,
      votedAt: forum_poll_ballots.updatedAt,
    })
    .from(forum_poll_ballots)
    .innerJoin(forum_polls, eq(forum_polls.id, forum_poll_ballots.pollId))
    .where(eq(forum_poll_ballots.userId, userId));
  if (ballots.length === 0) return [];

  const chosen = await db
    .select({
      label: forum_poll_options.label,
      position: forum_poll_options.position,
      rankPoints: forum_poll_selections.rankPoints,
      pollId: forum_poll_selections.pollId,
    })
    .from(forum_poll_selections)
    .innerJoin(
      forum_poll_options,
      eq(forum_poll_options.id, forum_poll_selections.optionId),
    )
    .where(
      and(
        eq(forum_poll_selections.userId, userId),
        inArray(
          forum_poll_selections.pollId,
          ballots.map(ballot => ballot.pollId),
        ),
      ),
    );

  const choicesByPoll = Map.groupBy(chosen, row => row.pollId);

  return ballots.map(({ additionalQuestions, ...ballot }) => {
    const chosenOptions = choicesByPoll.get(ballot.pollId) ?? [];
    const choicesAt = (start: number, end = Infinity) =>
      chosenOptions
        .filter(row => row.position >= start && row.position < end)
        .sort(
          (a, b) =>
            (b.rankPoints ?? 0) - (a.rankPoints ?? 0) ||
            a.position - b.position,
        )
        .map(row => row.label);
    return {
      ...ballot,
      choices: choicesAt(0, additionalQuestions?.[0]?.offset),
      ...(additionalQuestions?.length
        ? {
            additionalQuestions: additionalQuestions.map(
              ({ question, offset }, index) => ({
                question,
                choices: choicesAt(
                  offset,
                  additionalQuestions[index + 1]?.offset,
                ),
              }),
            ),
          }
        : {}),
    };
  });
};
