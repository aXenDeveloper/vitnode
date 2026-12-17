import type { Context } from "hono";
import type { WSContext } from "hono/ws";

import { expect, it, vi } from "vitest";

import { createReactionsLiveServer } from "./server";

it("does not acknowledge a join after the socket closed during the version read", async () => {
  const started = Promise.withResolvers<undefined>();
  const result = Promise.withResolvers<{ id: string; seq: number }[]>();
  const select = () => ({
    from: () => ({
      where: () => ({
        groupBy: async () => {
          started.resolve(undefined);
          return result.promise;
        },
      }),
    }),
  });
  const targets = [
    {
      pluginId: "forum",
      definition: {
        type: "forum.topic",
        parseId: (value: string) => value,
        access: async () =>
          Promise.resolve(new Map([["1", { canRead: true, authorId: null }]])),
      },
    },
  ];
  const c = {
    get: (name: string) =>
      name === "db" ? { select } : { reactions: { targets } },
  } as unknown as Context;
  const server = createReactionsLiveServer({
    registry: { join: vi.fn(), leave: vi.fn() },
  });
  const socket = { readyState: 1, send: vi.fn() };
  const ws = socket as unknown as WSContext;
  try {
    const join = server.handle({
      c,
      ws,
      data: {
        type: "join",
        clientId: "tab",
        pluginId: "forum",
        targetType: "forum.topic",
        ids: ["1"],
      },
    });
    await started.promise;
    expect(server.memberCount()).toBe(1);
    socket.readyState = 3;
    server.onConnectionClose(ws);
    result.resolve([{ id: "1", seq: 3 }]);
    await join;
    expect(socket.send).not.toHaveBeenCalled();
    expect(server.memberCount()).toBe(0);
  } finally {
    server.stop();
  }
});
