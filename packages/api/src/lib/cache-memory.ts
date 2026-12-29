import { isWorkerdRuntime } from "../ws/runtime";
import { WindowStore } from "./cache-window";

/**
 * Upper bound on how long the in-process store keeps a cached value, whatever
 * TTL the caller asked for.
 *
 * The trade-off: this store lives in one process. On a single instance an
 * invalidation (a revoked session, a demoted admin) deletes the entry directly,
 * so it takes effect at once. With several instances and no Redis, an
 * invalidation only reaches the instance that handled it - the others keep
 * serving their copy until it expires. Capping every TTL bounds that window to
 * a few seconds while still absorbing the burst of lookups an authenticated
 * page load makes. Configure Redis for a cache shared across instances.
 */
export const MEMORY_CACHE_MAX_TTL_SECONDS = 15;

/** Enough for every active session on a busy single instance, and bounded. */
export const MEMORY_CACHE_MAX_ENTRIES = 10_000;

// Charge two bytes per UTF-16 code unit without allocating an encoded copy.
// These are string budgets, separate from the count bound on object overhead.
const WORKER_BUDGET = {
  maxBytes: 4 * 1024 * 1024,
  maxEntries: 2_000,
  maxEntryBytes: 256 * 1024,
};
const PROCESS_BUDGET = {
  maxBytes: Number.POSITIVE_INFINITY,
  maxEntries: MEMORY_CACHE_MAX_ENTRIES,
  maxEntryBytes: Number.POSITIVE_INFINITY,
};

interface MemoryEntry {
  /** Epoch ms, or `null` for a key written without a TTL. */
  expiresAt: null | number;
  raw: string;
}

/**
 * The cache backend used when no Redis client is configured: a bounded LRU
 * over a `Map` (insertion order doubles as recency order). Holds serialized
 * JSON so callers get a fresh copy on every read, as they would from Redis.
 *
 * Keys written without a TTL (generation stamps such as the staff-permission
 * epoch) never expire on time, only by eviction - and since every entry filed
 * under an old generation stops being read once the stamp moves, LRU evicts
 * those entries before it ever evicts the stamp that still gets read.
 */
export class MemoryCacheStore {
  constructor(
    maxEntries?: number,
    budget = isWorkerdRuntime() ? WORKER_BUDGET : PROCESS_BUDGET,
  ) {
    this.budget = budget;
    this.maxEntries = maxEntries ?? budget.maxEntries;
  }

  private readonly budget: typeof WORKER_BUDGET;
  private bytes = 0;
  private readonly entries = new Map<string, MemoryEntry>();
  private readonly locks = new WindowStore<{ expiresAt: number }>();
  private readonly maxEntries: number;
  // A spike in long-lived viewer deduplication keys must not starve
  // background queue consumers of their short-lived processing leases.
  private readonly queueLocks = new WindowStore<{ expiresAt: number }>(128);

  private drop(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= 2 * (key.length + entry.raw.length);
    this.entries.delete(key);
  }

  private insert(key: string, entry: MemoryEntry): boolean {
    // An oversized replacement must still invalidate the previous value.
    this.drop(key);
    const bytes = 2 * (key.length + entry.raw.length);
    if (
      bytes > this.budget.maxEntryBytes ||
      bytes > this.budget.maxBytes ||
      this.maxEntries <= 0
    )
      return false;

    while (
      this.entries.size >= this.maxEntries ||
      this.bytes + bytes > this.budget.maxBytes
    ) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.drop(oldest.value);
    }

    this.entries.set(key, entry);
    this.bytes += bytes;

    return true;
  }

  private live(key: string, now = Date.now()): MemoryEntry | null {
    const entry = this.entries.get(key);
    if (!entry) return null;

    if (entry.expiresAt !== null && entry.expiresAt <= now) {
      this.drop(key);

      return null;
    }

    return entry;
  }

  /** A full cache must never release a live lock before its requested TTL. */
  acquireLock(key: string, ttlSeconds: number): boolean {
    const now = Date.now();
    const locks = key.startsWith("queue:") ? this.queueLocks : this.locks;
    if (locks.get(key, now)) return false;

    return locks.set(key, { expiresAt: now + ttlSeconds * 1000 }, now);
  }

  delete(keys: string[]): void {
    for (const key of keys) this.drop(key);
  }

  deleteByPrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.drop(key);
    }
  }

  get(key: string): null | string {
    const entry = this.live(key);
    if (!entry) return null;

    // Touch: move to the most-recently-used end.
    this.entries.delete(key);
    this.entries.set(key, entry);

    return entry.raw;
  }

  releaseLock(key: string): void {
    (key.startsWith("queue:") ? this.queueLocks : this.locks).delete(key);
  }

  /** Stores a value with a capped TTL. Returns false if it exceeds the budget. */
  set(key: string, raw: string, ttlSeconds?: number): boolean {
    const ttl =
      ttlSeconds && ttlSeconds > 0
        ? Math.min(ttlSeconds, MEMORY_CACHE_MAX_TTL_SECONDS)
        : null;

    return this.insert(key, {
      expiresAt: ttl === null ? null : Date.now() + ttl * 1000,
      raw,
    });
  }

  /** Atomic `SET NX EX`. The caller supplies the TTL for a typed claim. */
  setIfAbsent(key: string, raw: string, ttlSeconds: number): boolean {
    const now = Date.now();
    if (this.live(key, now)) return false;

    return this.insert(key, { expiresAt: now + ttlSeconds * 1000, raw });
  }
}
