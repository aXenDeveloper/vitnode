import {
  RateLimiterRes,
  RateLimiterStoreAbstract,
} from "rate-limiter-flexible";

import type { ResolvedRateLimiterOptions } from "./rate-limiter-config";

interface Counter {
  /** `null` never expires (a limit with `duration: 0`). */
  expiresAt: null | number;
  points: number;
}

interface UpsertResult extends Counter {
  isFirst: boolean;
}

const SWEEP_INTERVAL_MS = 60_000;

/**
 * In-memory counters for Cloudflare Workers, one set per isolate.
 *
 * `RateLimiterMemory` expires its counters with timers that it starts in the
 * async context the library was loaded in. On Workers that context belongs to
 * the first request, so every later request throws "Cannot call this
 * AsyncLocalStorage bound function outside of the request in which it was
 * created" and goes through unlimited. This store starts no timers: a counter
 * past its window is replaced when it is next used, and the others are dropped
 * at most once a minute.
 */
export class RateLimiterWorkerMemory extends RateLimiterStoreAbstract {
  constructor(options: ResolvedRateLimiterOptions & { keyPrefix: string }) {
    super({ ...options, storeClient: null });
  }
  private readonly counters = new Map<string, Counter>();

  private nextSweepAt = 0;

  private live(key: string, now: number): Counter | undefined {
    const counter = this.counters.get(key);

    return counter && (counter.expiresAt === null || counter.expiresAt > now)
      ? counter
      : undefined;
  }

  private sweep(now: number): void {
    if (now < this.nextSweepAt) return;
    this.nextSweepAt = now + SWEEP_INTERVAL_MS;
    for (const key of this.counters.keys()) {
      if (!this.live(key, now)) this.counters.delete(key);
    }
  }

  async _delete(key: string): Promise<boolean> {
    return await Promise.resolve(this.counters.delete(key));
  }

  async _get(key: string): Promise<null | UpsertResult> {
    const counter = this.live(key, Date.now());

    return await Promise.resolve(
      counter ? { ...counter, isFirst: false } : null,
    );
  }

  _getRateLimiterRes(
    _key: string,
    _changedPoints: number,
    { expiresAt, isFirst, points }: UpsertResult,
  ): RateLimiterRes {
    return new RateLimiterRes(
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
    const current = replace ? undefined : this.live(key, now);
    if (current) {
      current.points += points;

      return await Promise.resolve({ ...current, isFirst: false });
    }

    this.sweep(now);
    const counter: Counter = {
      expiresAt: durationMs > 0 ? now + durationMs : null,
      points,
    };
    this.counters.set(key, counter);

    return await Promise.resolve({ ...counter, isFirst: true });
  }
}
