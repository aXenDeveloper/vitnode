import type { Context } from "hono";

import { core_files } from "@vitnode/api/database/files";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildQueueTask } from "@/api/builders";
import { chats_conversations } from "@/database/conversations";
import { chats_files } from "@/database/messages";
import { manifest } from "@/manifest.gen";

import type { Db } from "./viewer";

/** Where everything chats stores lives, so leftovers can be told from other plugins' files. */
export const CHATS_FOLDER = "chats";

const FILES_PER_TASK = 100;

/** The stored files of `ids` this plugin owns and no chat refers to any more. */
const findUnused = async (db: Db, ids: readonly number[]) => {
  const own = and(
    inArray(core_files.id, [...ids]),
    eq(core_files.pluginId, manifest.id),
  );
  const [stored, inMessages, inAvatars] = await Promise.all([
    db.select({ id: core_files.id }).from(core_files).where(own),
    db
      .selectDistinct({ id: chats_files.fileId })
      .from(chats_files)
      .where(inArray(chats_files.fileId, [...ids])),
    db
      .select({ id: chats_conversations.avatarFileId })
      .from(chats_conversations)
      .where(
        and(
          isNotNull(chats_conversations.avatarFileId),
          inArray(chats_conversations.avatarFileId, [...ids]),
        ),
      ),
  ]);
  const used = new Set([...inMessages, ...inAvatars].map(row => row.id));

  return stored.map(row => row.id).filter(id => !used.has(id));
};

/** Deletes stored files nothing in chats refers to; one still used, or already gone, is left alone. */
export const dropUnusedFiles = async (
  c: Context,
  ids: readonly number[],
): Promise<number> => {
  if (ids.length === 0) return 0;
  const unused = await findUnused(c.get("db"), ids);
  for (const id of unused) {
    try {
      await c.get("storage").deleteFile(id, { force: true });
    } catch (error) {
      // 404: deleted meanwhile. 409: something outside chats uses it now.
      if (!(error instanceof HTTPException) || error.status >= 500) throw error;
    }
  }

  return unused.length;
};

export const dropFilesTask = buildQueueTask({
  name: "drop-files",
  description: "Deletes the stored files of removed messages",
  maxAttempts: 5,
  payload: z.object({
    fileIds: z.array(z.number().int().positive()).min(1).max(FILES_PER_TASK),
  }),
  handler: async (c, { fileIds }) => {
    await dropUnusedFiles(c, fileIds);
  },
});

/** Queues the deletion of stored files with the change that let go of them, so neither happens alone. */
export const queueFileDrop = async (
  c: Context,
  tx: Db,
  fileIds: readonly (null | number)[],
): Promise<void> => {
  const ids = [...new Set(fileIds)].filter(id => id !== null);
  for (let start = 0; start < ids.length; start += FILES_PER_TASK) {
    await c
      .get("queue")
      .dispatch(
        dropFilesTask,
        { fileIds: ids.slice(start, start + FILES_PER_TASK) },
        { tx },
      );
  }
};
