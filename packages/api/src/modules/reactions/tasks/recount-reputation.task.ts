import type { Context } from "hono";

import { z } from "zod";

import type { ContentDatabase } from "@/content/server/service";

import { buildQueueTask } from "@/builders";

const USERS_PER_TASK = 5000;

export const recountReputationQueueTask = buildQueueTask({
  name: "reactions-recount-reputation",
  payload: z.object({
    /** Emit no `reputation.changed`, for reactions of an import. */
    quiet: z.boolean().optional(),
    /** Users to recount; omit for everyone. */
    userIds: z
      .array(z.number().int().positive())
      .max(USERS_PER_TASK)
      .optional(),
  }),
  description:
    "Recompute members' reputation from the current points of the reactions they received",
  maxAttempts: 3,
  leaseSeconds: 15 * 60,
  handler: async (c, { quiet, userIds }) => {
    const { recountReputation } =
      await import("../../../lib/reactions/reputation");
    await recountReputation(c, userIds, { quiet });
  },
});

interface ReputationRecountOptions {
  priority?: number;
  quiet?: boolean;
  /** Store the tasks in this transaction, so they run only if it commits. */
  tx?: ContentDatabase;
}

/**
 * Queues a recount of `userIds` (everyone without it), in chunks the payload
 * allows. Answers the task ids.
 */
export const queueReputationRecount = async (
  c: Context,
  userIds?: readonly number[],
  { priority, quiet, tx }: ReputationRecountOptions = {},
): Promise<number[]> => {
  const dispatch = async (ids?: number[]): Promise<number[]> => {
    const { id } = await c
      .get("queue")
      .dispatch(
        recountReputationQueueTask,
        { quiet, userIds: ids },
        { priority, tx },
      );

    return id === null ? [] : [id];
  };
  if (!userIds) return await dispatch();

  const taskIds: number[] = [];
  for (let index = 0; index < userIds.length; index += USERS_PER_TASK) {
    taskIds.push(
      // One by one: `tx` is one connection.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      ...(await dispatch(userIds.slice(index, index + USERS_PER_TASK))),
    );
  }

  return taskIds;
};
