import type { Context } from "hono";
import type { WSContext } from "hono/ws";

import { SessionModel } from "@vitnode/api/models/session";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatsServerMessage } from "@/contract/live";

import { chats_settings } from "@/database/settings";
import { createWorld, VIEWER, type WorldOptions } from "@/tests/world";

import { createChatsLiveServer, type GlobalTyping } from "./server";

const MINUTE = 60_000;

/** Whether the connection's session still stands. */
let isSessionLive = true;
let server: ReturnType<typeof createChatsLiveServer> | undefined;

beforeEach(() => {
  isSessionLive = true;
  vi.spyOn(SessionModel.prototype, "isLiveFor").mockImplementation(async () =>
    Promise.resolve(isSessionLive),
  );
});
afterEach(() => {
  server?.stop();
  vi.restoreAllMocks();
});

const createLive = (options: WorldOptions = {}) => {
  const world = createWorld({
    kind: "global",
    members: [1, 2, 3],
    settings: { globalEnabled: true },
    ...options,
  });
  let time = Date.now();
  const published: GlobalTyping[] = [];
  const live = createChatsLiveServer({
    now: () => time,
    publishGlobalTyping: typing => {
      published.push(typing);
    },
    registry: { join: vi.fn(), leave: vi.fn() },
  });
  server = live;

  /** One member's connection. */
  const connect = (userId: null | number) => {
    const received: ChatsServerMessage[] = [];
    const ws = {
      readyState: 1,
      send: (raw: string) => {
        received.push((JSON.parse(raw) as { data: ChatsServerMessage }).data);
      },
    } as unknown as WSContext;
    const c = {
      get: (key: string) =>
        key === "user"
          ? userId && { id: userId, roleId: VIEWER.roleId }
          : world.c.get(key as never),
    } as unknown as Context;

    return {
      send: async (data: unknown) => {
        await live.handle({ c, data, ws });
      },
      types: () => received.map(item => item.type),
      ws,
    };
  };

  return {
    ...world,
    connect,
    live,
    pass: (ms: number) => {
      time += ms;
    },
    published,
  };
};

const JOIN = { tab: "a", type: "global.join" };
const TYPING = { conversationId: 5, isTyping: true, type: "typing" };

describe("joining the global chat", () => {
  it.each<[string, null | number, WorldOptions, boolean]>([
    ["is signed out", null, {}, true],
    ["finds it turned off", 1, { settings: {} }, true],
    [
      "may not read it",
      1,
      { roles: { viewer: { "global.read": false } } },
      true,
    ],
    ["is suspended", 1, { sanctions: { 1: "suspension" } }, true],
    ["signed out elsewhere", 1, {}, false],
  ])("refuses who %s", async (_, userId, options, isLive) => {
    isSessionLive = isLive;
    const { connect, live } = createLive(options);
    const socket = connect(userId);
    await socket.send(JOIN);

    expect(socket.types()).toEqual(["global.refused"]);
    expect(live.memberCount()).toBe(0);
  });

  it("stays joined until the last tab leaves", async () => {
    const { connect, live } = createLive();
    const socket = connect(1);
    await socket.send(JOIN);
    await socket.send({ ...JOIN, tab: "b" });
    await socket.send({ tab: "a", type: "global.leave" });

    expect(live.memberCount()).toBe(1);

    await socket.send({ tab: "b", type: "global.leave" });

    expect(live.memberCount()).toBe(0);
  });
});

describe("checking members again", () => {
  it("lets go of everyone at once when the chat is turned off", async () => {
    const { connect, live, set } = createLive();
    const socket = connect(1);
    await socket.send(JOIN);
    set(chats_settings, []);
    await live.recheckGlobal(null);

    expect(socket.types()).toEqual(["global.joined", "global.refused"]);
    expect(live.memberCount()).toBe(0);
  });

  it("notices a session that ended within a minute", async () => {
    const { connect, live, pass } = createLive();
    const socket = connect(1);
    await socket.send(JOIN);
    isSessionLive = false;
    pass(MINUTE);
    await live.sweep();

    expect(live.memberCount()).toBe(0);
  });

  it("does not trust an old check for ever while the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { connect, live, pass, set } = createLive();
    await connect(1).send(JOIN);
    set(chats_settings, () => {
      throw new Error("down");
    });

    pass(MINUTE);
    await live.recheckGlobal(null);
    expect(live.memberCount()).toBe(1);

    pass(2 * MINUTE);
    await live.recheckGlobal(null);
    expect(live.memberCount()).toBe(0);
  });
});

describe("typing", () => {
  it("in the global chat reaches open panels, except across a block or ignore", async () => {
    const { connect, published, sent } = createLive({
      blocks: [{ level: "ignore", other: 1, owner: 3 }],
      preferences: { 4: { shareTyping: false } },
      users: [1, 2, 3, 4],
    });
    const [typist, reader, ignoring, silent] = [1, 2, 3, 4].map(connect);
    for (const socket of [typist, reader, ignoring, silent]) {
      await socket.send(JOIN);
    }
    await typist.send(TYPING);

    expect(reader.types()).toContain("typing");
    for (const socket of [typist, ignoring, silent]) {
      expect(socket.types()).not.toContain("typing");
    }
    // Other instances have to leave them out too.
    expect(published).toMatchObject([{ excluded: [3] }]);
    expect(sent).toEqual([]);
  });

  it("in a group goes only to members who share it", async () => {
    const { connect, sent } = createLive({
      kind: "group",
      members: [1, 2, 3, 4],
      blocks: [{ level: "block", other: 1, owner: 4 }],
      preferences: { 3: { shareTyping: false } },
    });
    await connect(1).send(TYPING);

    expect(sent.map(item => item.userId)).toEqual([2]);
    expect(Object.keys(sent[0].data).sort()).toEqual([
      "conversationId",
      "eventId",
      "expiresAt",
      "isTyping",
      "type",
      "userId",
    ]);
  });

  it.each<[string, WorldOptions]>([
    ["keeps it to themselves", { preferences: { 1: { shareTyping: false } } }],
    ["is not in the conversation", { members: [2, 3] }],
    ["could not send a message", { sanctions: { 1: "posting_restriction" } }],
  ])("says nothing of who %s", async (_, options) => {
    const { connect, sent } = createLive({ kind: "group", ...options });
    await connect(1).send(TYPING);

    expect(sent).toEqual([]);
  });
});

describe("frames", () => {
  it("ignores what is not one of ours, such as a claimed user id", async () => {
    const { connect, sent } = createLive({ kind: "group" });
    const socket = connect(1);
    await socket.send({ ...TYPING, userId: 2 });
    await socket.send({ type: "messages" });
    await socket.send("global.join");

    expect(socket.types()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("stops listening to a connection that floods, for a minute", async () => {
    const { connect, pass, sent } = createLive({ kind: "group" });
    const socket = connect(1);
    for (let frame = 0; frame < 300; frame += 1) await socket.send(null);
    await socket.send(TYPING);
    expect(sent).toEqual([]);

    pass(MINUTE);
    await socket.send(TYPING);
    expect(sent).not.toEqual([]);
  });
});
