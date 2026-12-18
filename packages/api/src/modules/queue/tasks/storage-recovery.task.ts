import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { QueueDispatchOptions } from "@/models/queue";

import { buildQueueTask } from "@/builders";
import { core_queue } from "@/database/queue";

const objectKey = z
  .string()
  .min(1)
  .refine(
    key =>
      !key.includes("\\") &&
      !key.startsWith("/") &&
      !key.split("/").includes(".."),
  );
const payload = z.object({
  action: z.enum(["delete-public", "delete-private", "move"]),
  familyId: z.string().optional(),
  id: z.number().int().positive(),
  key: objectKey,
  variants: z.array(objectKey),
});
export type StorageWork = z.infer<typeof payload>;

export const storageRecoveryTask = buildQueueTask({
  name: "storage-recovery",
  description:
    "Resume an interrupted file transfer or clean up a committed deletion.",
  maxAttempts: 10,
  payload,
  handler: async (c, work) => {
    const { retryStorageWork } = await import("../../../lib/files/recovery");
    await retryStorageWork(c, work);
  },
});

// Give the request time to finish inline. A crash leaves a durable task.
export const stageStorageWork = async (
  c: Context,
  work: StorageWork,
  tx?: QueueDispatchOptions["tx"],
) => {
  const { id } = await c.get("queue").dispatch(storageRecoveryTask, work, {
    availableAt: new Date(Date.now() + 300_000),
    tx,
  });
  if (id === null) throw new Error("Could not schedule storage recovery");
  return id;
};

export const finishStorageWork = async (c: Context, ids: number[]) => {
  if (!ids.length) return;
  // A worker that already claimed a slow request owns its retry.
  await c
    .get("db")
    .delete(core_queue)
    .where(
      and(
        inArray(core_queue.id, ids),
        eq(core_queue.status, "pending"),
        eq(core_queue.pluginId, storageRecoveryTask.pluginId),
        eq(core_queue.name, storageRecoveryTask.name),
      ),
    );
};
