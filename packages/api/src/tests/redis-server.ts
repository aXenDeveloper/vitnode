import type { AddressInfo, Socket } from "node:net";

import { createServer } from "node:net";

/** What the client needs to connect, then to store and forget a value. */
const replyTo = (command: string): string => {
  if (command === "HELLO") return "%1\r\n$6\r\nserver\r\n$5\r\nredis\r\n";
  if (command === "GET") return "_\r\n";
  if (command === "DEL") return ":1\r\n";

  return "+OK\r\n";
};

/**
 * Something for the real Redis client to connect to, inside the test's own
 * process: it counts connections and keeps no data. Close it with `stop`.
 */
export const startRedisServer = async () => {
  const sockets = new Set<Socket>();
  const waiting = new Set<() => void>();
  let connections = 0;
  const server = createServer(socket => {
    connections++;
    sockets.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => {
      sockets.delete(socket);
      if (sockets.size > 0) return;
      for (const resolve of waiting) resolve();
      waiting.clear();
    });
    socket.on("data", data => {
      // One array of bulk strings per command: `*2\r\n$3\r\nGET\r\n$1\r\na\r\n`.
      for (const [, command] of data
        .toString()
        .matchAll(/\*\d+\r\n\$\d+\r\n([^\r]+)\r\n/g)) {
        socket.write(replyTo(command.toUpperCase()));
      }
    });
  });
  await new Promise<void>(resolve => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;

  return {
    /** Connections accepted so far. */
    connections: () => connections,
    /** Resolves once every client has hung up. */
    disconnected: async () => {
      if (sockets.size === 0) return;
      await new Promise<void>(resolve => {
        waiting.add(resolve);
      });
    },
    open: () => sockets.size,
    stop: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
      });
    },
    url: `redis://127.0.0.1:${port}`,
  };
};
