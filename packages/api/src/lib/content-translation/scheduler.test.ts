import { afterEach, describe, expect, it, vi } from "vitest";

import { QueueDeferError } from "../queue";
import { TranslationScheduler } from "./scheduler";

afterEach(() => {
  vi.useRealTimers();
});

describe("translation slots", () => {
  it("uses the next freed slot for a click while automatic work drains within the limit", async () => {
    vi.useFakeTimers();
    const scheduler = new TranslationScheduler();
    const order: string[] = [];
    const submit = async (name: string, manual = false) =>
      scheduler.run(2, manual, async () => {
        order.push(name);
        await new Promise(resolve => setTimeout(resolve, 1000));
      });
    const batch = Promise.all([
      submit("first"),
      submit("second"),
      submit("automatic"),
      submit("click", true),
    ]);
    await vi.advanceTimersByTimeAsync(999);
    expect(order).toEqual(["first", "second"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(order).toEqual(["first", "second", "click", "automatic"]);
    await vi.advanceTimersByTimeAsync(1000);
    await batch;
  });

  it("returns an expired waiter to the durable queue without leaking a slot", async () => {
    vi.useFakeTimers();
    const scheduler = new TranslationScheduler();
    const work = vi.fn(async () => await Promise.resolve());
    const held = scheduler.run(1, false, async () => {
      await new Promise(resolve => setTimeout(resolve, 30_000));
    });
    const waiting = expect(scheduler.run(1, true, work)).rejects.toBeInstanceOf(
      QueueDeferError,
    );
    await vi.advanceTimersByTimeAsync(30_000);
    await Promise.all([held, waiting]);
    await scheduler.run(1, false, work);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
