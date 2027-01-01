import { z } from "zod";

import { defineEvent } from "@/api/builders";

const zodTopicPinPayload = z.object({
  /** The moderator who pinned or unpinned it. */
  actorId: z.number().int().positive(),
  /** The forum the topic is pinned in. */
  forumId: z.number().int().positive(),
  topicId: z.number().int().positive(),
});

/** A moderator pinned a topic to the top of its forum. Emitted after the write. */
export const forumTopicPinnedEvent = defineEvent({
  name: "forum.topic.pinned",
  payload: zodTopicPinPayload,
});

/** A moderator unpinned a topic. Emitted after the write. */
export const forumTopicUnpinnedEvent = defineEvent({
  name: "forum.topic.unpinned",
  payload: zodTopicPinPayload,
});

const zodSolutionPayload = z.object({
  /**
   * Who changed it: the topic starter or a moderator, or `null` when the
   * forum cleared it because the answer was hidden, unpublished or deleted.
   */
  actorId: z.number().int().positive().nullable(),
  /** Whether the actor used `can_manage_solutions` rather than owning the topic. */
  byModerator: z.boolean(),
  /** The answer now, or `null` once it was cleared. */
  commentId: z.number().int().positive().nullable(),
  forumId: z.number().int().positive(),
  /** The answer before the change, or `null` when there was none. */
  previousCommentId: z.number().int().positive().nullable(),
  topicId: z.number().int().positive(),
  /** The selection's version after the change. */
  version: z.number().int().positive(),
});

/**
 * A topic got a solution, or its solution was replaced by another reply.
 * Emitted once per change, after the write commits; a retry choosing the same
 * reply changes nothing and emits nothing.
 */
export const forumTopicSolutionSelectedEvent = defineEvent({
  name: "forum.topic.solution_selected",
  payload: zodSolutionPayload,
});

/**
 * A topic's solution was removed - by its starter or a moderator, or by the
 * forum when the answer stopped being public. Emitted after the write
 * commits. Restoring the reply later does not select it again.
 */
export const forumTopicSolutionClearedEvent = defineEvent({
  name: "forum.topic.solution_cleared",
  payload: zodSolutionPayload,
});

const zodPollPayload = z.object({
  pollId: z.number().int().positive(),
  topicId: z.number().int().positive(),
  /** The forum the topic is in. */
  forumId: z.number().int().positive(),
});

const zodPollActorPayload = zodPollPayload.extend({
  /** The member or moderator who acted. */
  actorId: z.number().int().positive(),
});

/**
 * A poll was attached to a new topic, in the topic's own transaction. Emitted
 * after the commit, whether the topic went live or waits for review.
 */
export const forumPollCreatedEvent = defineEvent({
  name: "forum.poll.created",
  payload: zodPollActorPayload,
});

/** The author or a moderator changed a poll before its first ballot. */
export const forumPollUpdatedEvent = defineEvent({
  name: "forum.poll.updated",
  payload: zodPollActorPayload,
});

/** A poll was removed from its topic, before its first ballot. */
export const forumPollRemovedEvent = defineEvent({
  name: "forum.poll.removed",
  payload: zodPollActorPayload,
});

/**
 * Someone cast or replaced a ballot. Carries no member and no choice: totals
 * are read from the API with the reader's own access.
 */
export const forumPollVotedEvent = defineEvent({
  name: "forum.poll.voted",
  payload: zodPollPayload,
});

/** The author or a moderator closed a poll by hand. Final. */
export const forumPollClosedEvent = defineEvent({
  name: "forum.poll.closed",
  payload: zodPollActorPayload,
});

/** A moderator hid a poll from readers, or showed it again. */
export const forumPollSuppressedEvent = defineEvent({
  name: "forum.poll.suppressed",
  payload: zodPollActorPayload.extend({ suppressed: z.boolean() }),
});

export const forumPollEventDefinitions = [
  forumPollCreatedEvent,
  forumPollUpdatedEvent,
  forumPollRemovedEvent,
  forumPollVotedEvent,
  forumPollClosedEvent,
  forumPollSuppressedEvent,
] as const;

const zodPrefixPayload = z.object({
  /** The administrator who made the change. */
  actorId: z.number().int().positive().nullable(),
  prefixId: z.number().int().positive(),
  slug: z.string(),
});

/** An administrator created a topic prefix. Emitted after the write. */
export const forumPrefixCreatedEvent = defineEvent({
  name: "forum.prefix.created",
  payload: zodPrefixPayload,
});

/** A prefix was edited, or its forums changed. */
export const forumPrefixUpdatedEvent = defineEvent({
  name: "forum.prefix.updated",
  payload: zodPrefixPayload,
});

/** A prefix was merged into another one, which its topics have from now on. */
export const forumPrefixMergedEvent = defineEvent({
  name: "forum.prefix.merged",
  payload: zodPrefixPayload.extend({
    targetId: z.number().int().positive(),
    topicCount: z.number().int().nonnegative(),
  }),
});

/** A prefix was deleted; the topics that had it have none from now on. */
export const forumPrefixDeletedEvent = defineEvent({
  name: "forum.prefix.deleted",
  payload: zodPrefixPayload.extend({
    topicCount: z.number().int().nonnegative(),
  }),
});

export const forumPrefixEventDefinitions = [
  forumPrefixCreatedEvent,
  forumPrefixUpdatedEvent,
  forumPrefixMergedEvent,
  forumPrefixDeletedEvent,
];
