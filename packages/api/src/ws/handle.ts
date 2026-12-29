import type { Context } from "hono";
import type { WSContext, WSEvents, WSMessageReceive } from "hono/ws";

import { HTTPException } from "hono/http-exception";

import type { NotificationStateMessage } from "@/lib/notifications/types";
import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { WebSocketRegistry } from "@/ws/create-registry";
import type { RealtimeRuntime } from "@/ws/runtime";
import type { VitNodeWSMessage } from "@/ws/types";

import { findSanctions } from "@/lib/moderation/sanctions/load";
import { suspensionOf } from "@/lib/moderation/warnings/suspension";
import { DeviceModel } from "@/models/device";
import { getNotificationState } from "@/models/notifications/inbox";
import { SessionModel } from "@/models/session";
import { withConnectionIdentity } from "@/ws/handshake";
import { notificationsStateChannel } from "@/ws/notifications";
import { markWebSocketEnabled } from "@/ws/registry";
import { currentRealtimeRuntime, currentRealtimeScope } from "@/ws/runtime";
import {
  createMessageBacklog,
  createMessageLimit,
  withSessionCheckTimeout,
} from "@/ws/session-gate";
import { getWebSocketId, WS_PING_ID, WS_PONG_ID } from "@/ws/types";

const logError = (message: string, error: unknown): void => {
  // oxlint-disable-next-line no-console
  console.error(message, error);
};

/**
 * Keeps async socket work alive where the runtime asks for it (a Cloudflare
 * hub's `waitUntil`), and logs its failure instead of losing it.
 */
const track = (task: Promise<unknown>, label: string): void => {
  const settled = task.catch((error: unknown) => {
    logError(label, error);
  });
  currentRealtimeScope()?.keepAlive?.(settled);
};

const parseMessage = (raw: unknown): undefined | VitNodeWSMessage => {
  if (typeof raw !== "string") return undefined;

  try {
    const parsed: unknown = JSON.parse(raw);

    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "id" in parsed &&
      typeof (parsed as Record<string, unknown>).id === "string"
    ) {
      return parsed as VitNodeWSMessage;
    }
  } catch {
    /* ignore non-JSON messages */
  }

  return undefined;
};

const sendNotificationState = async (
  c: Context<EnvVitNode>,
  ws: WSContext,
  userId: number,
  isOpen: () => boolean,
): Promise<void> => {
  const state = await getNotificationState(c.get("db"), userId);
  // The socket may have closed while the state was read.
  if (!isOpen() || ws.readyState !== 1) return;
  ws.send(
    JSON.stringify({
      data: { ...state, reason: "reconciled" },
      id: notificationsStateChannel.id,
    } satisfies VitNodeWSMessage<NotificationStateMessage>),
  );
};

/**
 * The session is still there and the account is not suspended - which keeps the
 * session, but makes it a guest's. Both read live, past what the handshake
 * remembered.
 */
const mayStayOpen = async (
  c: Context<EnvVitNode>,
  userId: number,
): Promise<boolean> => {
  const [live, sanctions] = await Promise.all([
    new SessionModel(c).isLiveFor(userId),
    findSanctions(c, userId, { fresh: true }),
  ]);

  return live && !suspensionOf(sanctions);
};

/**
 * Where a connection is in its life. `checking`: the session may have been
 * revoked between the handshake and the registration, so it is read once more
 * and the app sees nothing of the connection until then. `refused`: the app
 * never will.
 */
type ConnectionPhase = "checking" | "closed" | "open" | "refused";

/**
 * Builds the Hono `upgradeWebSocket` handler for the app's `/ws` route: tracks
 * each connection with its signed-in user and routes incoming messages to the
 * matching `buildWebSocket` handler by id. The protocol is the same whichever
 * runtime performs the upgrade - `@hono/node-server` in a standalone API, or
 * Nitro through `@vitnode/core/ws/crossws` in a single app.
 *
 * The handshake runs through the API's middleware like any request, so the
 * session cookie decides the user (`null` for a guest) and the Hono context
 * stays available to every handler for the connection's lifetime. The
 * connection belongs to the realtime runtime that accepted the handshake: the
 * Node/Bun process, or the installation's Cloudflare hub. With Redis
 * configured it answers `503` until this instance is subscribed to the
 * realtime channel, so no socket is accepted that other instances cannot reach.
 *
 * A signed-in connection waits until its session is confirmed once more after
 * it was registered, so a session revoked meanwhile gets nothing. Until then it
 * receives no pushes and its messages wait, in order, in a bounded queue; a
 * revoked session closes it with `1008`, a check that fails or takes too long
 * with `1011`. Guests skip this.
 *
 * A message over 4 MiB, or over 64 KiB from a guest, closes the connection
 * with `1009` before it is parsed; more than 3,000 messages in 10 seconds, or
 * 300 from a guest, close it with `1008`. Set the server's own frame limit too
 * (Bun's `maxPayloadLength`, `maxPayload` of `ws`), so a larger frame is not
 * even buffered.
 *
 * Server-only. Call it once where the API mounts WebSockets.
 *
 * @param createEvents Optional connection-level handlers. Their `onMessage`
 * only receives messages that matched no registered socket. None of them runs
 * for a connection whose session was not confirmed.
 * @param options.runtime The runtime that owns accepted connections. Defaults
 * to the one current at the handshake - right for Node/Bun and the Cloudflare
 * hub; pass it only to pin connections to a runtime you created yourself.
 *
 * @example
 * ```ts
 * import { upgradeWebSocket } from "@hono/node-server";
 * import { websocketOriginMiddleware } from "@vitnode/api/middlewares/websocket-origin.middleware";
 * import { handleVitNodeWebSocket } from "@vitnode/api/ws/handle";
 *
 * app.get(
 *   "/ws",
 *   websocketOriginMiddleware(),
 *   upgradeWebSocket(handleVitNodeWebSocket()),
 * );
 * ```
 */
export function handleVitNodeWebSocket(
  createEvents?: (c: Context<EnvVitNode>) => Promise<WSEvents> | WSEvents,
  options: { runtime?: () => RealtimeRuntime } = {},
) {
  // Called once at boot when the app mounts `/ws`, so the admin integrations
  // panel can report the WebSocket endpoint as active.
  markWebSocketEnabled();
  const resolveRuntime = options.runtime ?? currentRealtimeRuntime;

  return async (c: Context<EnvVitNode>): Promise<WSEvents> => {
    const runtime = resolveRuntime();
    if (!(await runtime.ready())) {
      throw new HTTPException(503, {
        message: "Realtime is not ready on this instance yet.",
      });
    }
    const inline = await createEvents?.(c);
    const registered = c.get("core")?.webSockets ?? [];
    // Authenticated from the session cookie sent with the upgrade request, so
    // the server can target this connection's user (e.g. for notifications).
    const userId = c.get("user")?.id ?? null;
    const deviceId =
      userId === null
        ? null
        : ((await new DeviceModel(c).getExistingDeviceId())?.id ?? null);

    // A socket resumed after a hub's hibernation gets no `onOpen`: it was
    // checked before, and its handshake was just repeated.
    let phase: ConnectionPhase = "open";
    const phaseNow = (): ConnectionPhase => phase;
    // `@hono/bun` makes a new `WSContext` for every event, while the registry,
    // the rooms and the handlers know a connection by one.
    let pinned: undefined | WSContext;
    const pin = (ws: WSContext): WSContext => (pinned ??= ws);
    const backlog = createMessageBacklog();
    const limit = createMessageLimit({ guest: userId === null });
    // Closed for a message over its limit: what still arrives is not read.
    let cutOff = false;

    const receive = (
      event: MessageEvent<WSMessageReceive>,
      ws: WSContext,
    ): void => {
      const message = parseMessage(event.data);
      if (message?.id === WS_PING_ID) {
        ws.send(
          JSON.stringify({
            data: null,
            id: WS_PONG_ID,
          } satisfies VitNodeWSMessage),
        );

        return;
      }
      const target = message
        ? registered.find(webSocket => getWebSocketId(webSocket) === message.id)
        : undefined;

      if (message && target) {
        const send = (data: unknown) => {
          ws.send(
            JSON.stringify({
              id: message.id,
              data,
            } satisfies VitNodeWSMessage),
          );
        };

        try {
          track(
            Promise.resolve(
              target.onMessage({ c, data: message.data, send, ws }),
            ),
            "WebSocket handler error:",
          );
        } catch (error) {
          logError("WebSocket handler error:", error);
        }

        return;
      }

      // Fall back to the connection-level handler for unmatched messages.
      inline?.onMessage?.(event, ws);
    };

    const refuse = (ws: WSContext, code: number, reason: string): void => {
      if (phase !== "checking") return;
      phase = "refused";
      backlog.take();
      runtime.registry?.remove(ws);
      try {
        ws.close(code, reason);
      } catch {
        // Already closed.
      }
    };

    /** Lets a signed-in connection in once its session is confirmed. */
    const admit = async (
      event: Event,
      ws: WSContext,
      registry: WebSocketRegistry,
      memberId: number,
    ): Promise<void> => {
      let live: boolean;
      try {
        live = await withSessionCheckTimeout(mayStayOpen(c, memberId));
      } catch (error) {
        logError("WebSocket session check error:", error);
        refuse(ws, 1011, "Session check failed");

        return;
      }
      if (phase !== "checking") return;
      // `activate` is false when a revocation closed the connection while its
      // session was read.
      if (!live || !registry.activate(ws)) {
        refuse(ws, 1008, "Signed out");

        return;
      }

      phase = "open";
      track(
        sendNotificationState(c, ws, memberId, () => phaseNow() === "open"),
        "WebSocket notification state error:",
      );
      try {
        inline?.onOpen?.(event, ws);
      } catch (error) {
        logError("WebSocket open handler error:", error);
      }
      for (const held of backlog.take()) {
        if (phaseNow() !== "open") return;
        try {
          receive(held, ws);
        } catch (error) {
          logError("WebSocket message handler error:", error);
        }
      }
    };

    return withConnectionIdentity(
      {
        onOpen: (event, opened) => {
          const ws = pin(opened);
          const { registry } = runtime;
          if (!registry) {
            // Only a runtime that owns sockets may accept one; anything else is
            // a misconfigured route.
            logError(
              "WebSocket opened outside a socket host:",
              new Error(`The ${runtime.kind} runtime owns no sockets.`),
            );
            ws.close(1011, "Realtime host unavailable");

            return;
          }
          // Track the connection so the server can push messages to it.
          if (userId === null) {
            registry.add(ws, null);
            inline?.onOpen?.(event, ws);

            return;
          }
          phase = "checking";
          // Registered before the session is read: a revocation that commits
          // after the read finds the connection and closes it.
          registry.add(ws, userId, deviceId, { pending: true });
          track(admit(event, ws, registry, userId), "WebSocket open error:");
        },
        onClose: (event, closed) => {
          const ws = pin(closed);
          const wasOpen = phase === "open";
          phase = wasOpen || phase === "closed" ? "closed" : "refused";
          backlog.take();
          runtime.registry?.remove(ws);
          if (wasOpen) inline?.onClose?.(event, ws);
        },
        onError: inline?.onError
          ? (event, failed) => {
              if (phase === "checking" || phase === "refused") {
                logError("WebSocket error before its session check:", event);

                return;
              }
              inline.onError?.(event, pin(failed));
            }
          : undefined,
        onMessage: (event, sender) => {
          const ws = pin(sender);
          if (cutOff || phase === "closed" || phase === "refused") return;
          const exceeded = limit.check(event.data);
          if (exceeded) {
            cutOff = true;
            if (phase === "checking") {
              refuse(ws, exceeded.code, exceeded.reason);
            } else {
              ws.close(exceeded.code, exceeded.reason);
            }

            return;
          }
          if (phase === "open") {
            receive(event, ws);

            return;
          }
          if (!backlog.add(event)) {
            refuse(ws, 1008, "Too many messages");
          }
        },
      },
      { deviceId, userId },
    );
  };
}
