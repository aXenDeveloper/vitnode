import type { Context } from "hono";
import type { WSContext, WSEvents } from "hono/ws";

import { Hono } from "hono";
import { vi } from "vitest";

import type { WebSocketConfig } from "@/lib/websocket";
import type {
  EnvVariablesVitNode,
  EnvVitNode,
} from "@/middlewares/global.middleware";

import { core_notification_user_state } from "@/database/notifications";
import { core_moderation_sanctions } from "@/database/warnings";
import { buildWebSocket } from "@/lib/websocket";
import { SessionModel } from "@/models/session";
import { upgradeWebSocket } from "@/ws/crossws.server";
import { handleVitNodeWebSocket } from "@/ws/handle";
import { wsRegistry } from "@/ws/registry";
import { getWebSocketId } from "@/ws/types";

import { createMemoryDb } from "./memory-db";
import { SESSION_AUTHORIZATION } from "./sessions";

export const SOCKET_MEMBER_ID = 7;
export const SOCKET_ROOM = "room";

/** The session checks new sockets are waiting for, answered by the test. */
export const holdSessionChecks = () => {
  const checks: {
    reject: (error: Error) => void;
    resolve: (live: boolean) => void;
  }[] = [];
  vi.spyOn(SessionModel.prototype, "isLiveFor").mockImplementation(
    async () =>
      await new Promise<boolean>((resolve, reject) => {
        checks.push({ reject, resolve });
      }),
  );

  return checks;
};

/**
 * An API with a mounted `/api/ws` and one socket that joins {@link SOCKET_ROOM}
 * and answers. Every handshake is {@link SOCKET_MEMBER_ID}'s, or a guest's with
 * `?guest=1`.
 */
export const createSocketApp = () => {
  const handled: { data: unknown; ws: WSContext }[] = [];
  const echo: WebSocketConfig = {
    ...buildWebSocket({
      id: "echo",
      onMessage: ({ data, send, ws }) => {
        handled.push({ data, ws });
        wsRegistry.join(ws, SOCKET_ROOM, "tab");
        send(data);
      },
    }),
    module: "test",
    pluginId: "@vitnode/test",
  };
  const inline = {
    onClose: vi.fn<NonNullable<WSEvents["onClose"]>>(),
    onError: vi.fn<NonNullable<WSEvents["onError"]>>(),
    onMessage: vi.fn<NonNullable<WSEvents["onMessage"]>>(),
    onOpen: vi.fn<NonNullable<WSEvents["onOpen"]>>(),
  };
  const { db } = createMemoryDb([
    [
      core_notification_user_state,
      [{ revision: 1, unreadCount: 2, userId: SOCKET_MEMBER_ID }],
    ],
  ]);
  const createEvents = handleVitNodeWebSocket(() => inline);

  const app = new Hono<EnvVitNode>().basePath("/api");
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
      webSockets: [echo],
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("db", db as unknown as EnvVariablesVitNode["db"]);
    c.set(
      "user",
      (c.req.query("guest")
        ? null
        : { id: SOCKET_MEMBER_ID }) as EnvVariablesVitNode["user"],
    );
    await next();
  });
  app.get("/ws", upgradeWebSocket(createEvents));
  app.get("/events", async c => {
    events = await createEvents(c as Context<EnvVitNode>);

    return c.body(null, 204);
  });

  /** Suspends the member's account, as a moderator would meanwhile. */
  const suspend = async () => {
    await db.insert(core_moderation_sanctions).values({
      endsAt: null,
      revokedAt: null,
      source: "manual",
      startsAt: new Date(),
      type: "suspension",
      userId: SOCKET_MEMBER_ID,
    });
  };

  let events: undefined | WSEvents;
  /** The raw handlers of one handshake, as `@hono/bun` gets them. */
  const handshake = async (search = ""): Promise<WSEvents> => {
    events = undefined;
    await app.request(`/api/events${search}`);
    if (!events) throw new Error("The handshake was refused");

    return events;
  };

  return {
    app,
    echoId: getWebSocketId(echo),
    handled,
    handshake,
    inline,
    suspend,
  };
};
