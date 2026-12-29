import { createServer } from "node:net";
import { describe, expect, it } from "vitest";

import { scanUpload } from "@/lib/files/scan";

import { ClamAvScanner } from "./clamav";

describe("ClamAV adapter", () => {
  it.each([
    ["stream: OK\0", 200],
    ["stream: Test.Signature FOUND\0", 422],
    ["stream: Unknown ERROR\0", 503],
    ["stream: OK", 503],
  ] as const)("handles %j", async (reply, status) => {
    const expected = Buffer.from("zINSTREAM\0\x00\x00\x00\x03abc\0\0\0\0");
    let received = Buffer.alloc(0);
    const server = createServer(socket => {
      socket.on("data", (chunk: Buffer) => {
        received = Buffer.concat([received, chunk]);
        if (received.length >= expected.length) {
          socket.write(reply.slice(0, 3));
          socket.end(reply.slice(3));
        }
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Missing test port.");
      const scanner = ClamAvScanner({
        host: "127.0.0.1",
        port: address.port,
        timeoutMs: 2000,
      });
      const result = scanUpload(scanner, Buffer.from("abc"));
      if (status === 200)
        await expect(result).resolves.toMatchObject({ verdict: "clean" });
      else await expect(result).rejects.toMatchObject({ status });
      expect(received).toEqual(expected);
    } finally {
      server.close();
    }
  });
});
