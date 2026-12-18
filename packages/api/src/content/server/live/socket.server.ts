import { z } from "zod";

import type { ContentLiveServerMessage } from "@/content/live/protocol";
import type { RealtimeRuntime } from "@/ws/runtime";

import { contentAnyIdSchema } from "@/content/ids";
import {
  contentLiveChannel,
  contentLiveDocRoom,
} from "@/content/live/protocol";
import { buildWebSocket } from "@/lib/websocket";
import {
  currentRealtimeRuntime,
  registerRealtimeHostCommand,
} from "@/ws/runtime";

import type * as LiveModule from "./server";

import { onContentLiveFilesDeleted, onContentLiveReset } from "./hooks";
import { encodeContentLiveBytes } from "./messages";

const RESET_COMMAND = "vitnode.content.live.reset";
const FILE_DELETED_COMMAND = "vitnode.content.live.file-deleted";

// Messages arriving during the first import must reach the per-socket queue
// in arrival order. Only the module is shared, never the runtime or server.
let liveModule: Promise<typeof LiveModule> | undefined;
const loadLiveServer = async (runtime: RealtimeRuntime) => {
  liveModule ??= import("./server");

  return (await liveModule).contentLiveServerOf(runtime);
};

const roomSchema = z.object({
  contentTypeId: z.string().min(1).max(200),
  itemId: contentAnyIdSchema,
});

// Loaded documents live with the sockets, so a reset or a deleted file that an
// HTTP request handles is applied where they are: in-process on Node/Bun, in
// the hub on Cloudflare.
registerRealtimeHostCommand(RESET_COMMAND, async (runtime, payload) => {
  const room = roomSchema.parse(payload);
  const server = await loadLiveServer(runtime);
  server.documents.resetRecord(room);

  return null;
});

registerRealtimeHostCommand(FILE_DELETED_COMMAND, async (runtime, payload) => {
  const { fileId } = z
    .object({
      fileId: z.union([z.number().int(), z.array(z.number().int()).nonempty()]),
    })
    .parse(payload);

  const server = await loadLiveServer(runtime);

  return server.patchLoadedFileDeleted(fileId);
});

onContentLiveReset(async ({ c, room }) => {
  const { createContentDocumentStore } = await import("./document-store");
  // The loaded copy goes first, so it cannot persist itself over the deletion.
  await currentRealtimeRuntime().runOnHost(RESET_COMMAND, room);
  await createContentDocumentStore(c).deleteRecord(room);
});

onContentLiveFilesDeleted(async ({ c, fileIds }) => {
  const runtime = currentRealtimeRuntime();
  const { patchStoredContentDocuments } = await import("./document-store");
  const patchLoaded = async (fileId: number | number[]) =>
    z
      .array(z.string())
      .nullable()
      .parse(await runtime.runOnHost(FILE_DELETED_COMMAND, { fileId })) ?? [];
  const loaded = new Set<string>();
  try {
    for (const room of await patchLoaded(
      fileIds.length === 1 ? fileIds[0] : fileIds,
    ))
      loaded.add(room);
  } catch (error) {
    if (fileIds.length === 1) throw error;
    // During a rolling upgrade older hosts accept one ID per command.
    for (const id of fileIds) {
      for (const room of await patchLoaded(id)) loaded.add(room);
    }
  }
  const stored = patchStoredContentDocuments(c, {
    fileIds,
    skip: ref => loaded.has(contentLiveDocRoom(ref)),
  });
  for await (const { ref, update } of stored) {
    runtime.realtime.toRoom(contentLiveDocRoom(ref), contentLiveChannel, {
      doc: ref,
      from: null,
      type: "doc:update",
      update: encodeContentLiveBytes(update),
    } satisfies ContentLiveServerMessage);
  }
});

export const contentLiveWebSocket = buildWebSocket({
  description:
    "Content Engine live editing: presence and collaborative rich text documents.",
  id: "live",
  onMessage: async ({ c, data, ws }) => {
    const server = await loadLiveServer(currentRealtimeRuntime());
    await server.handle({ c, data, ws });
  },
});
