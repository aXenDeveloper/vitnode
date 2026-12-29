import { describe, expect, it, vi } from "vitest";

import { scanUpload } from "./scan";

describe("scanUpload", () => {
  it.each(["error", null, undefined, true])(
    "fails closed on an invalid verdict %j",
    async verdict => {
      const scan = vi.fn().mockResolvedValue(verdict);
      await expect(
        scanUpload({ name: "test", scan }, new Uint8Array()),
      ).rejects.toMatchObject({ status: 503 });
    },
  );

  it("does not propagate provider error details", async () => {
    const scan = vi.fn().mockRejectedValue(new Error("internal address"));
    const result = scanUpload({ name: "test", scan }, new Uint8Array());
    await expect(result).rejects.toMatchObject({ status: 503 });
    await expect(result).rejects.not.toThrow("internal address");
  });

  it("aborts stalled providers even when they ignore the deadline", async () => {
    vi.useFakeTimers();
    try {
      const scan = vi.fn().mockReturnValue(new Promise(() => {}));
      const result = scanUpload(
        { name: "test", scan, timeoutMs: 200 },
        new Uint8Array(),
      );
      const rejected = expect(result).rejects.toMatchObject({ status: 503 });
      await vi.advanceTimersByTimeAsync(200);
      await rejected;
      expect(scan.mock.calls[0]?.[0].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
