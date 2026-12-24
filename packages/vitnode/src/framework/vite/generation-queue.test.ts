import { describe, expect, it } from "vitest";

import { createGenerationQueue } from "./generation-queue";

/** A run function whose passes are resolved by the test, in any order. */
const controllablePass = () => {
  const started: string[] = [];
  const finished: string[] = [];
  const pending: { fail: (error: Error) => void; finish: () => void }[] = [];
  let next = 0;

  return {
    /** In-flight passes, oldest first, each with its own resolver. */
    pending,
    /** Which passes ran, in the order they were entered. */
    started,
    /** Which passes completed, in the order they completed. */
    finished,
    run: async (): Promise<void> => {
      const id = `pass-${next++}`;

      started.push(id);

      return new Promise<void>((resolve, reject) => {
        pending.push({
          fail: (error: Error) => {
            finished.push(id);
            reject(error);
          },
          finish: () => {
            finished.push(id);
            resolve();
          },
        });
      });
    },
  };
};

/**
 * Let the microtask queue drain without waiting for any pass to finish, as
 * `settled()` would. Several turns, because a chained pass is entered a couple
 * of microtasks after the one before it resolves.
 */
const tick = async (turns = 6): Promise<void> => {
  for (let i = 0; i < turns; i++) await Promise.resolve();
};

const errorsOf = () => {
  const errors: unknown[] = [];

  return { errors, onError: (error: unknown) => errors.push(error) };
};

describe("serialization", () => {
  it("never runs two passes at once", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();
    expect(pass.started).toEqual(["pass-0"]);

    // Two more watcher events while the first pass is still reading.
    queue.request();
    queue.request();
    await tick();

    expect(pass.started).toEqual(["pass-0"]);
    expect(pass.pending).toHaveLength(1);

    pass.pending[0].finish();
    await tick();
    pass.pending[1].finish();
    await queue.settled();
  });

  /**
   * Unserialized, the older pass would write last and the files would describe
   * a state already replaced. The passes are settled in the opposite order to
   * show there was never a second one to settle.
   */
  it("cannot let an older pass finish after a newer one", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request(); // watch event A
    await tick();
    queue.request(); // watch event B, while A is still running

    await tick();

    expect(pass.pending).toHaveLength(1);

    pass.pending[0].finish(); // A completes
    await tick();

    pass.pending[1].finish();
    await queue.settled();
    expect(pass.finished).toEqual(["pass-0", "pass-1"]);
  });

  it("runs the queued pass after the running one, not instead of it", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();
    queue.request();

    pass.pending[0].finish();
    await tick();

    expect(pass.started).toEqual(["pass-0", "pass-1"]);
    pass.pending[1].finish();
    await queue.settled();
    expect(pass.finished).toEqual(["pass-0", "pass-1"]);
  });
});

describe("coalescing", () => {
  /**
   * Rebuilding a plugin causes dozens of watcher events for one logical change.
   */
  it("collapses a burst of requests into a single queued pass", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();

    for (let i = 0; i < 40; i++) queue.request();

    pass.pending[0].finish();
    await tick();

    // Forty events, one extra pass - and it is still running, so nothing else
    // was queued behind it either.
    expect(pass.started).toEqual(["pass-0", "pass-1"]);

    pass.pending[1].finish();
    await queue.settled();
    expect(pass.started).toEqual(["pass-0", "pass-1"]);
  });

  /** The running pass has already read the old bytes. */
  it("still queues a change that arrives after a pass started reading", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();
    expect(pass.started).toEqual(["pass-0"]);

    // The edit that this running pass cannot have seen.
    queue.request();

    pass.pending[0].finish();
    await tick();

    expect(pass.started).toEqual(["pass-0", "pass-1"]);

    pass.pending[1].finish();
    await queue.settled();
  });

  it("is idle again once everything asked for has run", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    expect(queue.isBusy()).toBe(false);

    queue.request();
    expect(queue.isBusy()).toBe(true);

    await tick();
    pass.pending[0].finish();
    await queue.settled();

    expect(queue.isBusy()).toBe(false);
  });

  it("starts a fresh pass for a change that arrives after it went idle", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();
    pass.pending[0].finish();
    await queue.settled();

    queue.request();
    await tick();
    pass.pending[1].finish();
    await queue.settled();

    expect(pass.started).toEqual(["pass-0", "pass-1"]);
  });
});

describe("a pass that throws", () => {
  /** Otherwise a typo in a manifest would need a dev server restart. */
  it("reports the failure and keeps the queue running", async () => {
    const pass = controllablePass();
    const { errors, onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    queue.request();
    await tick();
    pass.pending[0].fail(new Error("bad manifest"));
    await queue.settled();

    expect(errors).toHaveLength(1);
    expect(String(errors[0])).toContain("bad manifest");

    queue.request();
    await tick();
    expect(pass.started).toEqual(["pass-0", "pass-1"]);

    pass.pending[1].finish();
    await queue.settled();
    expect(errors).toHaveLength(1);
  });

  it("never rejects out of request(), which a watcher callback cannot catch", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    expect(() => {
      queue.request();
    }).not.toThrow();

    await tick();
    pass.pending[0].fail(new Error("boom"));

    await expect(queue.settled()).resolves.toBeUndefined();
  });
});

describe("no unrestricted async", () => {
  it("holds at most one running pass and one queued one, ever", async () => {
    const pass = controllablePass();
    const { onError } = errorsOf();
    const queue = createGenerationQueue(pass.run, onError);

    // Five bursts of twenty-five watcher events, each drained before the next.
    for (let round = 0; round < 5; round++) {
      for (let i = 0; i < 25; i++) queue.request();

      await tick();

      // Exactly one pass entered per burst, and nothing else in flight.
      expect(pass.pending).toHaveLength(round + 1);
      expect(pass.started).toHaveLength(round + 1);

      pass.pending[round].finish();
      await queue.settled();
    }

    expect(pass.started).toHaveLength(5);
    expect(pass.finished).toEqual(pass.started);
  });
});
