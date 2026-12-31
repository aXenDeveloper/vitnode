import { WSContext } from "hono/ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createSocketApp,
  holdSessionChecks,
  SOCKET_MEMBER_ID,
  SOCKET_ROOM,
} from "@/tests/socket-app";

import { notificationsStateChannel } from "./notifications";
import { wsRegistry } from "./registry";
import {
  WS_PENDING_MAX_MESSAGES,
  WS_PENDING_MAX_SIZE,
  WS_SESSION_CHECK_TIMEOUT_MS,
} from "./session-gate";
import { WS_PING_ID, WS_PONG_ID } from "./types";

/**
 * Drives the handlers the way `@hono/bun` does: a new `WSContext` for every
 * event, each with the `readyState` of that moment.
 */
const connect = async (
  app: ReturnType<typeof createSocketApp>,
  search?: string,
) => {
  const events = await app.handshake(search);
  const close = vi.fn<(code?: number, reason?: string) => void>();
  const sent: { data: unknown; id: string }[] = [];
  const context = () =>
    new WSContext({
      close,
      readyState: 1,
      send: data => {
        sent.push(JSON.parse(data as string) as (typeof sent)[number]);
      },
    });
  events.onOpen?.(new Event("open"), context());

  return {
    close,
    sent,
    end: () => {
      events.onClose?.(new Event("close") as CloseEvent, context());
    },
    fail: () => {
      events.onError?.(new Event("error"), context());
    },
    say: (data: unknown, id = app.echoId) => {
      events.onMessage?.(
        new MessageEvent("message", { data: JSON.stringify({ data, id }) }),
        context(),
      );
    },
  };
};

type Client = Awaited<ReturnType<typeof connect>>;

const settle = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

const pushToEverybody = () => {
  wsRegistry.broadcast("push", "all");
  wsRegistry.sendToUser(SOCKET_MEMBER_ID, "push", "user");
  wsRegistry.toRoom(SOCKET_ROOM, "push", "room");
};

const PUSHED = ["all", "user", "room"].map(data => ({ data, id: "push" }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a signed-in socket whose session is being checked", () => {
  it("gets nothing and reaches no handler, then everything in order", async () => {
    const app = createSocketApp();
    const checks = holdSessionChecks();
    const client = await connect(app);

    client.say(null, WS_PING_ID);
    client.say(1);
    client.say("unmatched", "unknown");
    client.say(2);
    pushToEverybody();
    await settle();

    expect(client.sent).toEqual([]);
    expect(app.handled).toEqual([]);
    expect(app.inline.onOpen).not.toHaveBeenCalled();
    expect(app.inline.onMessage).not.toHaveBeenCalled();

    checks[0]?.resolve(true);
    await settle();
    client.say(3);

    expect(app.inline.onOpen).toHaveBeenCalledOnce();
    expect(app.inline.onMessage).toHaveBeenCalledOnce();
    expect(app.handled.map(({ data }) => data)).toEqual([1, 2, 3]);
    expect(
      client.sent.filter(({ id }) => id !== notificationsStateChannel.id),
    ).toEqual([
      { data: null, id: WS_PONG_ID },
      ...[1, 2, 3].map(data => ({ data, id: app.echoId })),
    ]);
    expect(client.sent).toContainEqual({
      data: { reason: "reconciled", revision: 1, unread: 2 },
      id: notificationsStateChannel.id,
    });

    client.sent.length = 0;
    pushToEverybody();
    expect(client.sent).toEqual(PUSHED);
    client.end();
  });

  it.each<
    [
      string,
      number | undefined,
      (
        client: Client,
        check: ReturnType<typeof holdSessionChecks>[number],
      ) => Promise<void> | void,
    ]
  >([
    ["the session is gone", 1008, (_, check) => check.resolve(false)],
    [
      "the check fails",
      1011,
      (_, check) => check.reject(new Error("database is down")),
    ],
    [
      "the check takes too long",
      1011,
      async () => {
        await vi.advanceTimersByTimeAsync(WS_SESSION_CHECK_TIMEOUT_MS);
      },
    ],
    [
      "the member is signed out meanwhile",
      1008,
      () => {
        wsRegistry.closeUser(SOCKET_MEMBER_ID, null, 1008, "Session revoked");
      },
    ],
    ["the client leaves meanwhile", undefined, client => client.end()],
    [
      "the client leaves and its connection fails after",
      undefined,
      client => {
        client.end();
        client.fail();
      },
    ],
    [
      "too many messages arrive",
      1008,
      client => {
        for (let sent = 0; sent < WS_PENDING_MAX_MESSAGES; sent++) {
          client.say(sent);
        }
      },
    ],
    [
      "the messages are too big",
      1008,
      client => {
        client.say("x".repeat(WS_PENDING_MAX_SIZE / 2));
        client.say("x".repeat(WS_PENDING_MAX_SIZE / 2));
      },
    ],
  ])("never gets in once %s", async (_, code, refuse) => {
    const app = createSocketApp();
    const checks = holdSessionChecks();
    const client = await connect(app);
    client.say("early");
    client.fail();

    await refuse(client, checks[0]);
    await settle();
    expect(client.close.mock.calls[0]?.[0]).toBe(code);
    expect(wsRegistry.connectionCount()).toBe(0);

    // The late answer, after the socket was given up.
    checks[0]?.resolve(true);
    await settle();
    client.say("late");
    pushToEverybody();
    client.end();

    expect(client.sent).toEqual([]);
    expect(app.handled).toEqual([]);
    for (const handler of Object.values(app.inline)) {
      expect(handler).not.toHaveBeenCalled();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never gets in when the account was suspended since the handshake, although the session is live", async () => {
    const app = createSocketApp();
    const checks = holdSessionChecks();
    await app.suspend();
    const client = await connect(app);
    client.say("early");

    checks[0]?.resolve(true);
    await settle();

    expect(client.close.mock.calls[0]?.[0]).toBe(1008);
    expect(wsRegistry.connectionCount()).toBe(0);
    expect(app.handled).toEqual([]);
    expect(app.inline.onOpen).not.toHaveBeenCalled();
  });

  it("stays open when another member's sockets are closed", async () => {
    const app = createSocketApp();
    const checks = holdSessionChecks();
    const client = await connect(app);

    wsRegistry.closeUser(SOCKET_MEMBER_ID + 1, null, 1008, "Session revoked");
    checks[0]?.resolve(true);
    await settle();

    expect(client.close).not.toHaveBeenCalled();
    expect(app.inline.onOpen).toHaveBeenCalledOnce();
    client.end();
  });

  it("does not pass its fate on to the socket that reconnects", async () => {
    const app = createSocketApp();
    const checks = holdSessionChecks();
    const first = await connect(app);
    first.end();
    const second = await connect(app);

    checks[0]?.resolve(true);
    await settle();
    expect(app.inline.onOpen).not.toHaveBeenCalled();

    checks[1]?.resolve(true);
    await settle();
    pushToEverybody();

    expect(app.inline.onOpen).toHaveBeenCalledOnce();
    expect(first.sent).toEqual([]);
    expect(second.sent).toEqual(expect.arrayContaining(PUSHED.slice(0, 2)));
    second.end();
  });
});

it("leaves the registry and its rooms although every event brings a new context", async () => {
  const app = createSocketApp();
  const checks = holdSessionChecks();
  const client = await connect(app);
  checks[0]?.resolve(true);
  await settle();
  client.say(1);
  client.say(2);
  expect(app.handled[0]?.ws).toBe(app.handled[1]?.ws);
  expect(wsRegistry.membersOf(SOCKET_ROOM)).toHaveLength(1);

  client.end();

  expect(app.inline.onClose).toHaveBeenCalledOnce();
  expect(wsRegistry.connectionCount()).toBe(0);
  expect(wsRegistry.membersOf(SOCKET_ROOM)).toEqual([]);
});

it("lets a guest in at once, without a session check", async () => {
  const app = createSocketApp();
  const checks = holdSessionChecks();

  const client = await connect(app, "?guest=1");
  client.say(1);
  pushToEverybody();

  expect(checks).toEqual([]);
  expect(app.inline.onOpen).toHaveBeenCalledOnce();
  expect(client.sent).toEqual([
    { data: 1, id: app.echoId },
    PUSHED[0],
    PUSHED[2],
  ]);
  client.end();
});
