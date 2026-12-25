import { buildWebSocket } from "@vitnode/api/lib/websocket";
import {
  currentRealtimeRuntime,
  type RealtimeRuntime,
  registerRealtimeHostCommand,
} from "@vitnode/api/ws/runtime";
import { z } from "zod";

import type { ChatsLiveServer, GlobalTyping } from "./server";

import { RECHECK_GLOBAL } from "./recheck";
import { createChatsLiveServer } from "./server";

const LIVE_SERVICE = "@vitnode/chats:live";
const GLOBAL_TYPING = "@vitnode/chats:global.typing";

const zodRecheck = z.object({ userId: z.number().int().nullable() });
const zodGlobalTyping = z.object({
  excluded: z.array(z.number().int()),
  message: z.object({
    conversationId: z.number().int(),
    eventId: z.string(),
    expiresAt: z.string(),
    isTyping: z.boolean(),
    type: z.literal("typing"),
    userId: z.number().int(),
  }),
}) satisfies z.ZodType<GlobalTyping>;

/** The live server of the runtime that owns the sockets: one per Node or Bun process, one per Cloudflare hub. */
export const chatsLiveServerOf = (runtime: RealtimeRuntime): ChatsLiveServer =>
  runtime.service(LIVE_SERVICE, owner => {
    const { registry } = owner;
    if (!registry) {
      throw new Error(
        `Chats need a socket host; the ${owner.kind} runtime owns no sockets.`,
      );
    }
    const server = createChatsLiveServer({
      registry,
      bind: owner.bind,
      publishGlobalTyping: typing => {
        owner.publishToInstances(GLOBAL_TYPING, typing);
      },
    });
    registry.onConnectionClose(server.onConnectionClose);
    owner.onInstanceMessage(({ data, topic }) => {
      if (topic === RECHECK_GLOBAL) {
        const parsed = zodRecheck.safeParse(data);
        // `recheckGlobal` handles its own errors.
        if (parsed.success) void server.recheckGlobal(parsed.data.userId);
      }
      if (topic === GLOBAL_TYPING) {
        const parsed = zodGlobalTyping.safeParse(data);
        if (parsed.success) server.deliverGlobalTyping(parsed.data);
      }
    });

    return server;
  });

registerRealtimeHostCommand(RECHECK_GLOBAL, async (runtime, payload) => {
  const { userId } = zodRecheck.parse(payload);
  await chatsLiveServerOf(runtime).recheckGlobal(userId);

  return null;
});

export const chatsLiveWebSocket = buildWebSocket({
  id: "live",
  description:
    "Chats: typing signals, and following the global chat while it is open. Messages, reads and settings go over HTTP.",
  onMessage: async params => {
    await chatsLiveServerOf(currentRealtimeRuntime()).handle(params);
  },
});
