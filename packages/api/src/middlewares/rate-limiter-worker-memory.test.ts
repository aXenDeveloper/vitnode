import { RateLimiterRes } from "rate-limiter-flexible";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RateLimiterWorkerMemory } from "./rate-limiter-worker-memory";

describe("Worker rate limits under pressure", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("refuses new keys until an expired counter is collected", async () => {
    vi.useFakeTimers();
    const limiter = new RateLimiterWorkerMemory(
      { duration: 10, keyPrefix: "test", points: 2 },
      1,
    );

    await limiter.consume("first");
    await expect(limiter.consume("second")).rejects.toBeInstanceOf(
      RateLimiterRes,
    );
    expect((await limiter.consume("first")).remainingPoints).toBe(0);
    await expect(limiter.consume("first")).rejects.toBeInstanceOf(
      RateLimiterRes,
    );

    vi.advanceTimersByTime(10_000);
    expect((await limiter.consume("second")).remainingPoints).toBe(1);
  });

  it("keeps duration-zero limits until explicitly removed", async () => {
    vi.useFakeTimers();
    const limiter = new RateLimiterWorkerMemory(
      { duration: 0, keyPrefix: "test", points: 1 },
      1,
    );

    await limiter.consume("first");
    vi.advanceTimersByTime(120_000);
    await expect(limiter.consume("second")).rejects.toBeInstanceOf(
      RateLimiterRes,
    );
    await expect(limiter.consume("first")).rejects.toBeInstanceOf(
      RateLimiterRes,
    );

    await limiter.delete("first");
    expect((await limiter.consume("second")).remainingPoints).toBe(0);
  });
});
