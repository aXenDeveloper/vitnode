import type { ContentSubmissionRequirement } from "@vitnode/api/content";

import { CONTENT_SUBMISSION_REQUIREMENTS } from "@vitnode/api/content";
import { core_users } from "@vitnode/api/database/users";
import { type SQL, sql } from "drizzle-orm";
import {
  camelCase,
  check,
  foreignKey,
  index,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";

import type { ForumPollMode, ForumPollResults } from "@/polls/contract";

import { FORUM_POLL_MODES, FORUM_POLL_RESULTS } from "@/polls/contract";

import { forum_topics } from "./topics";

// Inlined, because a CHECK constraint's DDL cannot carry bind parameters.
const inList = (values: readonly string[]): SQL =>
  // The values are constants from `@/polls/contract`, and quotes are doubled.
  // react-doctor-disable-next-line react-doctor/raw-sql-injection-risk
  sql.raw(values.map(value => `'${value.replaceAll("'", "''")}'`).join(", "));

/**
 * The one poll a topic may have, and its rules. The row goes with the topic
 * when the topic is deleted for good; a trashed topic keeps it. `version`
 * guards edits; once a ballot exists the question, choices and rules are
 * frozen. `proposed` holds an edit waiting for a moderator, apart from the
 * live values. `heldAt` marks a poll whose deadline passed before its topic
 * was published: it is not shown until its author corrects or removes it.
 */
export const forum_polls = camelCase.table.withRLS(
  "forum_polls",
  t => ({
    id: t.serial().primaryKey(),
    topicId: t
      .integer()
      .notNull()
      .unique()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    presentation: t.jsonb().$type<{
      title?: string;
      description?: string;
      opensAt?: string;
      shuffle?: boolean;
      publicVotes?: boolean;
      ranked?: boolean;
      images?: (null | string)[];
    }>(),
    /** Anonymous historical totals only. Never accepted by a public write. */
    historicalResults: t.jsonb().$type<{ voters: number; votes: number[] }>(),
    /** Null for a single question. Each offset starts a new group within
     * the poll's ordered choices. No existing option or ballot needs a rewrite. */
    additionalQuestions: t.jsonb().$type<
      {
        question: string;
        mode: ForumPollMode;
        maxChoices: number;
        offset: number;
        optional?: boolean;
      }[]
    >(),
    question: t.varchar({ length: 200 }).notNull(),
    mode: t.varchar({ length: 16 }).$type<ForumPollMode>().notNull(),
    maxChoices: t.smallint().notNull().default(1),
    allowVoteChange: t.boolean().notNull().default(false),
    results: t
      .varchar({ length: 16 })
      .$type<ForumPollResults>()
      .notNull()
      .default("after_vote"),
    closesAt: t.timestamp(),
    closedAt: t.timestamp(),
    closedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    suppressedAt: t.timestamp(),
    suppressedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    heldAt: t.timestamp(),
    proposed: t.jsonb().$type<Record<string, unknown>>(),
    proposedAt: t.timestamp(),
    /** Another person has to apply the edit: a sanction on its author asked for review. */
    proposalRequirement: t
      .varchar({ enum: CONTENT_SUBMISSION_REQUIREMENTS, length: 32 })
      .$type<ContentSubmissionRequirement>(),
    version: t.integer().notNull().default(1),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    check(
      "forum_polls_mode_check",
      sql`${t.mode} IN (${inList(FORUM_POLL_MODES)})`,
    ),
    check(
      "forum_polls_results_check",
      sql`${t.results} IN (${inList(FORUM_POLL_RESULTS)})`,
    ),
    check(
      "forum_polls_max_choices_check",
      sql`${t.maxChoices} BETWEEN 1 AND 10`,
    ),
    // Open polls with a deadline, for the deadline sweep.
    index("forum_polls_closes_at_idx")
      .on(t.closesAt)
      .where(sql`${t.closedAt} IS NULL AND ${t.closesAt} IS NOT NULL`),
  ],
);

/** A poll's choices, in `position` order. Ids stay stable across edits. */
export const forum_poll_options = camelCase.table.withRLS(
  "forum_poll_options",
  t => ({
    id: t.serial().primaryKey(),
    pollId: t
      .integer()
      .notNull()
      .references(() => forum_polls.id, { onDelete: "cascade" }),
    position: t.smallint().notNull(),
    label: t.varchar({ length: 100 }).notNull(),
  }),
  t => [
    // The target of a selection's composite key: an option of *this* poll.
    unique("forum_poll_options_poll_id_id_key").on(t.pollId, t.id),
    index("forum_poll_options_poll_id_position_idx").on(t.pollId, t.position),
  ],
);

/**
 * One member's ballot in one poll. The member is stored privately, only for
 * uniqueness and eligibility. Only an explicit consent exposes the display name. `revision` grows with each
 * replacement. The row goes with the member and with the poll.
 */
export const forum_poll_ballots = camelCase.table.withRLS(
  "forum_poll_ballots",
  t => ({
    pollId: t
      .integer()
      .notNull()
      .references(() => forum_polls.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    publicConsent: t.boolean(),
    revision: t.integer().notNull().default(1),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.pollId, t.userId] }),
    index("forum_poll_ballots_user_id_idx").on(t.userId),
  ],
);

/**
 * The options one ballot chose. The composite keys tie each row to its ballot
 * and to an option of the same poll, so a selection can never point at
 * another poll's option.
 */
export const forum_poll_selections = camelCase.table.withRLS(
  "forum_poll_selections",
  t => ({
    pollId: t.integer().notNull(),
    userId: t.integer().notNull(),
    optionId: t.integer().notNull(),
    rankPoints: t.smallint(),
  }),
  t => [
    primaryKey({ columns: [t.pollId, t.userId, t.optionId] }),
    foreignKey({
      name: "forum_poll_selections_ballot_fkey",
      columns: [t.pollId, t.userId],
      foreignColumns: [forum_poll_ballots.pollId, forum_poll_ballots.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "forum_poll_selections_option_fkey",
      columns: [t.pollId, t.optionId],
      foreignColumns: [forum_poll_options.pollId, forum_poll_options.id],
    }).onDelete("cascade"),
    // The totals: one grouped count per poll.
    index("forum_poll_selections_poll_id_option_id_idx").on(
      t.pollId,
      t.optionId,
    ),
  ],
);
