import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createSocketApp,
  holdSessionChecks,
  SOCKET_MEMBER_ID,
  SOCKET_ROOM,
} from "@/tests/socket-app";

import type { CloudflareServerWebSocket } from "./types";

import { createVitNodeRealtimeHub } from "./hub";

// The module exists only inside workerd, so there is nothing to inject.
vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
    ctx: unknown;
    env: unknown;
  },
}));

const OPEN = 1;
const CLOSING = 2;

/** The server end of a pair, which outlives the hub like in the runtime. */
const fakeSocket = () => {
  let attachment = "null";
  const state = { readyState: OPEN };
  const sent: { data: unknown; id: string }[] = [];
  const close = vi.fn<(code?: number, reason?: string) => void>(() => {
    state.readyState = CLOSING;
  });
  const socket: CloudflareServerWebSocket = {
    accept: () => undefined,
    addEventListener: () => undefined,
    close,
    deserializeAttachment: () => JSON.parse(attachment) as unknown,
    protocol: "",
    get readyState() {
      return state.readyState;
    },
    send: data => {
      sent.push(JSON.parse(data as string) as (typeof sent)[number]);
    },
    serializeAttachment: value => {
      attachment = JSON.stringify(value);
    },
  };

  return { close, sent, socket };
};

type FakeSocket = ReturnType<typeof fakeSocket>;

/** One Durable Object: `wake` starts a new instance over the same storage. */
const createHost = () => {
  const app = createSocketApp();
  const accepted: FakeSocket[] = [];
  const created: FakeSocket[] = [];
  let rooms: { member: string; room: string; socket: string }[] = [];
  let answer = async (request: Request) => await app.app.fetch(request);

  vi.stubGlobal(
    "WebSocketPair",
    class {
      constructor() {
        const server = fakeSocket();
        created.push(server);
        this[1] = server.socket;
      }
      0 = {};
      1: CloudflareServerWebSocket;
    },
  );
  // Node refuses to build a `101`, which only workerd can answer with.
  const NodeResponse = Response;
  vi.stubGlobal(
    "Response",
    class extends NodeResponse {
      constructor(body?: BodyInit | null, init?: ResponseInit) {
        super(body, init?.status === 101 ? { ...init, status: 200 } : init);
      }
    },
  );

  const Hub = createVitNodeRealtimeHub({
    api: () => async request => await answer(request),
  });
  const exec = (query: string, ...values: unknown[]) => {
    const [socket, room, member] = values as string[];
    if (query.startsWith("INSERT OR IGNORE")) {
      rooms.push({ member, room, socket });
    }
    if (query.startsWith("DELETE")) {
      rooms = rooms.filter(row => row.socket !== socket);
    }

    return {
      toArray: () => (query.startsWith("SELECT socket") ? [...rooms] : []),
    };
  };
  const wake = () =>
    new Hub(
      {
        acceptWebSocket: (socket: CloudflareServerWebSocket) => {
          accepted.push(...created.filter(one => one.socket === socket));
        },
        getWebSockets: () =>
          accepted
            .filter(({ socket }) => socket.readyState === OPEN)
            .map(({ socket }) => socket),
        id: { name: "hub" },
        storage: { sql: { exec } },
        waitUntil: () => undefined,
      },
      {},
    );
  let hub = wake();

  const connect = async () => {
    await hub.fetch(
      new Request("https://site.example/api/ws", {
        headers: { upgrade: "websocket" },
      }),
    );
    const socket = accepted.at(-1);
    if (!socket) throw new Error("The upgrade was refused");

    return socket;
  };

  return {
    ...app,
    connect,
    close: (client: FakeSocket) => {
      hub.webSocketClose(client.socket, 1000, "");
    },
    onHandshake: (next: typeof answer) => {
      answer = next;
    },
    push: async () => {
      await hub.dispatch({ data: "all", id: "push", type: "broadcast" });
      await hub.dispatch({
        data: "user",
        id: "push",
        type: "sendToUser",
        userId: SOCKET_MEMBER_ID,
      });
      await hub.dispatch({
        data: "room",
        id: "push",
        room: SOCKET_ROOM,
        type: "toRoom",
      });
    },
    say: async (client: FakeSocket, data: unknown) => {
      await hub.webSocketMessage(
        client.socket,
        JSON.stringify({ data, id: app.echoId }),
      );
    },
    signOut: async () => {
      await hub.dispatch({
        deviceId: null,
        type: "closeUser",
        userId: SOCKET_MEMBER_ID,
      });
    },
    wake: () => {
      hub = wake();
    },
  };
};

const pushes = ({ sent }: FakeSocket) =>
  sent.flatMap(({ data, id }) => (id === "push" ? [data] : []));

const settle = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a hub that hibernates", () => {
  it("asks a socket whose session check it lost to reconnect", async () => {
    const host = createHost();
    holdSessionChecks();
    const client = await host.connect();
    await host.push();
    await host.say(client, 1);

    // The check went away with the evicted instance, so it never answers.
    host.wake();
    await host.push();
    await host.say(client, 2);

    expect(client.close).toHaveBeenCalledWith(1012, "Reconnect");
    expect(client.sent).toEqual([]);
    expect(host.handled).toEqual([]);
  });

  it("restores a checked socket with its room and handlers", async () => {
    const host = createHost();
    const checks = holdSessionChecks();
    const client = await host.connect();
    await host.say(client, 1);
    expect(host.handled).toEqual([]);
    checks[0]?.resolve(true);
    await settle();
    expect(host.handled.map(({ data }) => data)).toEqual([1]);

    host.wake();
    await host.push();
    await host.say(client, 2);

    expect(pushes(client)).toEqual(["all", "user", "room"]);
    expect(host.handled.map(({ data }) => data)).toEqual([1, 2]);
    // The replayed handshake authenticated it; it does not open again.
    expect(checks).toHaveLength(1);
    expect(host.inline.onOpen).toHaveBeenCalledOnce();
    host.close(client);
    expect(host.inline.onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ["the member is signed out", async (h: Host) => h.signOut()],
    [
      "the client leaves",
      async (h: Host, client: FakeSocket) => Promise.resolve(h.close(client)),
    ],
  ])(
    "drops the message that woke it when %s during the replayed handshake",
    async (_, end) => {
      const host = createHost();
      const checks = holdSessionChecks();
      const client = await host.connect();
      checks[0]?.resolve(true);
      await settle();
      host.wake();
      host.onHandshake(async request => {
        const response = await host.app.fetch(request);
        await end(host, client);

        return response;
      });

      await host.say(client, 1);

      expect(host.handled).toEqual([]);
    },
  );
});

type Host = ReturnType<typeof createHost>;
