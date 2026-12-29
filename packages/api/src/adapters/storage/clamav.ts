import { Socket } from "node:net";

import type { FileScanner } from "@/lib/files/scan";

type ClamAvOptions = {
  /** Per adapter instance. Excess uploads fail closed instead of queuing in memory. */
  maxConcurrent?: number;
  timeoutMs?: number;
} & ({ host: string; port?: number } | { socketPath: string });

/**
 * One clamd INSTREAM request per socket. Use a private socket or a trusted
 * network. The protocol does not authenticate peers or encrypt uploads.
 */
export const ClamAvScanner = (options: ClamAvOptions): FileScanner => {
  const limit = options.maxConcurrent ?? 4;
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("Expected a positive ClamAV concurrency limit.");

  let running = 0;
  return {
    name: "ClamAV",
    timeoutMs: options.timeoutMs ?? 15_000,
    scan: async ({ body, signal }) => {
      signal.throwIfAborted();
      if (running >= limit || body.byteLength > 0xffff_ffff)
        throw new Error("ClamAV scan capacity exceeded.");

      const socket = new Socket();
      const abort = () => socket.destroy(new Error("ClamAV scan aborted."));
      running++;
      try {
        return await new Promise<"clean" | "infected">((resolve, reject) => {
          const fail = () => reject(new Error("Incomplete ClamAV scan."));
          let reply = "";
          signal.addEventListener("abort", abort, { once: true });
          socket.once("error", fail);
          socket.once("close", fail);
          socket.once("connect", () => {
            const size = Buffer.alloc(4);
            size.writeUInt32BE(body.byteLength);
            socket.write("zINSTREAM\0");
            if (body.byteLength > 0) {
              socket.write(size);
              socket.write(body);
            }
            socket.write(Buffer.alloc(4));
          });
          socket.on("data", (chunk: Buffer) => {
            if (reply.length + chunk.length > 4096) {
              fail();
              return;
            }
            reply += chunk.toString("latin1");
            if (!reply.includes("\0")) return;
            if (reply === "stream: OK\0") resolve("clean");
            else if (reply.startsWith("stream: ") && reply.endsWith(" FOUND\0"))
              resolve("infected");
            else fail();
          });
          if ("socketPath" in options) socket.connect(options.socketPath);
          else socket.connect(options.port ?? 3310, options.host);
        });
      } finally {
        signal.removeEventListener("abort", abort);
        socket.destroy();
        running--;
      }
    },
  };
};
