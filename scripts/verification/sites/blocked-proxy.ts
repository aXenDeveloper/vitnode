import { createServer } from "node:http";

export interface BlockedProxy {
  /** `host:port` of every request a site tried to send out. */
  attempts: () => string[];
  close: () => Promise<void>;
  url: string;
}

/**
 * The only way out a site under test is given: a proxy that answers every
 * request with 403 and remembers where it wanted to go. A journey can then
 * never reach a real mail, AI, CAPTCHA, storage or payment service.
 */
export const startBlockedProxy = async (): Promise<BlockedProxy> => {
  const attempts = new Set<string>();
  const server = createServer((request, response) => {
    attempts.add(URL.parse(request.url ?? "")?.host ?? "unknown");
    response.writeHead(403).end();
  });
  server.on("connect", (request, socket) => {
    attempts.add(request.url ?? "unknown");
    socket.on("error", () => undefined);
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;

  return {
    attempts: () => [...attempts].sort(),
    close: async () => {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
    url: `http://127.0.0.1:${String(port)}`,
  };
};
