import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MEMORY_CACHE_MAX_TTL_SECONDS, MemoryCacheStore } from "./cache-memory";

describe("MemoryCacheStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("caps a long TTL at the in-memory maximum", () => {
    const store = new MemoryCacheStore();
    store.set("key", "1", 3600);

    vi.advanceTimersByTime(MEMORY_CACHE_MAX_TTL_SECONDS * 1000 - 1);
    expect(store.get("key")).toBe("1");

    vi.advanceTimersByTime(1);
    expect(store.get("key")).toBeNull();
  });

  it("keeps a shorter TTL as given", () => {
    const store = new MemoryCacheStore();
    store.set("key", "1", 2);

    vi.advanceTimersByTime(2000);

    expect(store.get("key")).toBeNull();
  });

  it("honours a lock's TTL in full rather than capping it", () => {
    const store = new MemoryCacheStore(1);
    expect(store.acquireLock("lock", 55)).toBe(true);
    store.set("a", "1");
    store.set("b", "2");

    vi.advanceTimersByTime(MEMORY_CACHE_MAX_TTL_SECONDS * 1000);
    expect(store.acquireLock("lock", 55)).toBe(false);

    vi.advanceTimersByTime(55_000);
    expect(store.acquireLock("lock", 55)).toBe(true);
  });

  it("can drain the queue when viewer deduplication is saturated", () => {
    const store = new MemoryCacheStore();
    for (let i = 0; i < 10_000; i++)
      store.acquireLock(`content-view:${i}`, 1800);
    expect(store.acquireLock("content-view:next", 1800)).toBe(false);
    expect(store.acquireLock("queue:process", 55)).toBe(true);
    expect(store.acquireLock("queue:process", 55)).toBe(false);
    store.releaseLock("queue:process");
    expect(store.acquireLock("queue:process", 55)).toBe(true);
  });

  it("charges keys and values, removes oversized replacements and releases space", () => {
    const store = new MemoryCacheStore(undefined, {
      maxEntries: 10,
      maxBytes: 16,
      maxEntryBytes: 10,
    });
    store.set("a", "123");
    store.set("b", "123");
    store.get("a");
    store.set("cc", "123");
    expect(store.get("a")).toBeNull();
    expect(store.get("b")).toBeNull();

    expect(store.set("cc", "1234")).toBe(false);
    expect(store.get("cc")).toBeNull();
    store.set("a", "123");
    store.set("b", "123");
    expect(store.get("a")).toBe("123");
    expect(store.get("b")).toBe("123");
  });

  it("evicts the least recently used key once full", () => {
    const store = new MemoryCacheStore(2);
    store.set("a", "1", 10);
    store.set("b", "2", 10);
    store.get("a");

    store.set("c", "3", 10);

    expect(store.get("a")).toBe("1");
    expect(store.get("b")).toBeNull();
    expect(store.get("c")).toBe("3");
  });
});
