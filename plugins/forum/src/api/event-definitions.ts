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
