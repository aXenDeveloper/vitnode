import type {
  RateLimiterRes,
  RateLimiterStoreAbstract,
} from "rate-limiter-flexible";

import Result from "rate-limiter-flexible/lib/RateLimiterRes.js";
import Store from "rate-limiter-flexible/lib/RateLimiterStoreAbstract.js";

import { WindowStore } from "@/lib/cache-window";

import type { ResolvedRateLimiterOptions } from "./rate-limiter-config";

// Keep the published declaration on the public package types.
const StoreBase: typeof RateLimiterStoreAbstract = Store;

interface Counter {
  /** `null` never expires (a limit with `duration: 0`). */
  expiresAt: null | number;
  points: number;
}

interface UpsertResult extends Counter {
  isFirst: boolean;
}

/**
 * In-memory counters for Cloudflare Workers, one set per isolate.
 *
 * `RateLimiterMemory` expires its counters with timers that it starts in the
 * async context the library was loaded in. On Workers that context belongs to
 * the first request, so every later request throws "Cannot call this
 * AsyncLocalStorage bound function outside of the request in which it was
 * created" and goes through unlimited. This store starts no timers: a counter
 * past its window is replaced when it is next used. Each new window sweeps
 * up to eight counters. A saturated category refuses new keys until space
 * opens up, so live limits (including duration zero) cannot be evicted.
 */
export class RateLimiterWorkerMemory extends StoreBase {
  constructor(
    options: ResolvedRateLimiterOptions & { keyPrefix: string },
    maxCounters?: number,
  ) {
    super({ ...options, storeClient: null });
    this.counters = new WindowStore<Counter>(maxCounters);
  }

  private readonly counters: WindowStore<Counter>;

  async _delete(key: string): Promise<boolean> {
    return await Promise.resolve(this.counters.delete(key));
  }

  async _get(key: string): Promise<null | UpsertResult> {
    const counter = this.counters.get(key, Date.now());

    return await Promise.resolve(
      counter ? { ...counter, isFirst: false } : null,
    );
  }

  _getRateLimiterRes(
    _key: string,
    _changedPoints: number,
    { expiresAt, isFirst, points }: UpsertResult,
  ): RateLimiterRes {
    return new Result(
      Math.max(this.points - points, 0),
      expiresAt === null ? -1 : Math.max(expiresAt - Date.now(), 0),
      points,
      isFirst,
    );
  }

  async _upsert(
    key: string,
    points: number,
    durationMs: number,
    replace = false,
  ): Promise<UpsertResult> {
    const now = Date.now();
    const current = replace ? undefined : this.counters.get(key, now);
    if (current) {
      current.points += points;

      return await Promise.resolve({ ...current, isFirst: false });
    }

    const counter: Counter = {
      expiresAt: durationMs > 0 ? now + durationMs : null,
      points,
    };
    if (!this.counters.set(key, counter, now)) {
      // The library converts an over-limit result to RateLimiterRes (429).
      // Throwing a generic storage error would instead fail open.
      return await Promise.resolve({
        expiresAt: now + 1000,
        isFirst: false,
        points: this.points + 1,
      });
    }

    return await Promise.resolve({ ...counter, isFirst: true });
  }
}
