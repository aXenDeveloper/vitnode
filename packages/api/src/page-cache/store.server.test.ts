import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createMemoryPageCacheStore,
  latestPageCacheInvalidation,
} from "./store.server";

describe("Worker page cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("expires entries and stamps without creating request-owned timers", async () => {
    const { entries, tags } = createMemoryPageCacheStore();
    await entries.set("a", "html", { ttl: 3 });
    await tags.set("hard:a", 1, { ttl: 4 });
    expect(vi.getTimerCount()).toBe(0);
    expect(await entries.get("a")).toBe("html");

    vi.advanceTimersByTime(3000);
    expect(await entries.get("a")).toBeNull();
    expect(await tags.get("hard:a")).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(await tags.get("hard:a")).toBeNull();
  });

  it("keeps a hard invalidation effective when the stamp budget fills", async () => {
    const store = createMemoryPageCacheStore();
    await store.tags.set("hard:hidden", 100);
    await store.tags.set("soft:" + "x".repeat(1024 * 1024), 200);

    expect(
      await latestPageCacheInvalidation(store, ["hidden"], "hard"),
    ).toBeGreaterThanOrEqual(100);
    expect(
      await latestPageCacheInvalidation(store, ["unrelated"], "hard"),
    ).toBe(200);
  });
});
