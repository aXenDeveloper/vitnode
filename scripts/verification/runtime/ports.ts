import { createServer } from "node:net";

const handedOut = new Set<number>();

const ephemeralPort = async (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("The system gave no port."));
      });
    });
  });

/** A free loopback port, never the same one twice in this process. */
export const freePort = async (): Promise<number> => {
  for (;;) {
    const port = await ephemeralPort();
    if (handedOut.has(port)) continue;
    handedOut.add(port);

    return port;
  }
};
