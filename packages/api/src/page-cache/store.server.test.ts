import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestCacheClient } from "@/tests/cache";

import {
  createMemoryPageCacheStore,
  createRedisPageCacheStore,
  latestPageCacheInvalidation,
} from "./store.server";
import { decodePageCacheTags } from "./tags";

const redis = () =>
  Object.assign(createTestCacheClient(), { sendCommand: vi.fn() });

describe("Redis page cache", () => {
  it("finds the newest matching stamp across bounded reads and keeps hard and soft tags separate", async () => {
    const client = redis();
    const get = vi.spyOn(client, "get");
    const mGet = vi.spyOn(client, "mGet");
    const store = createRedisPageCacheStore(client);
    const tags = Array.from({ length: 1_000 }, (_, i) => `post/${i}`);
    await store.tags.set("hard:post%2F0", 40);
    await store.tags.set("hard:post%2F999", 20);
    await store.tags.set("soft:post%2F999", 60);
    expect(await latestPageCacheInvalidation(store, [], "hard")).toBe(0);
    expect(await latestPageCacheInvalidation(store, tags, "hard")).toBe(40);
    expect(mGet).toHaveBeenCalledTimes(2);
    expect(get).not.toHaveBeenCalled();
    expect(await latestPageCacheInvalidation(store, tags, "soft")).toBe(60);
  });

  it("propagates a failed read instead of treating a hard invalidation as missing", async () => {
    const client = redis();
    vi.spyOn(client, "mGet").mockRejectedValueOnce(new Error("offline"));
    await expect(
      latestPageCacheInvalidation(
        createRedisPageCacheStore(client),
        ["a", "b"],
        "hard",
      ),
    ).rejects.toThrow("offline");
  });
});

it("keeps encoded tags on both sides of malformed header values", () => {
  expect(decodePageCacheTags(" a%20b, , %ZZ, a%2Cb ")).toEqual(["a b", "a,b"]);
});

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

  it("expires only the elapsed stamps when checking a group of tags", async () => {
    const store = createMemoryPageCacheStore();
    const tags = ["a", "missing", "post/2"];
    const latest = async () =>
      await latestPageCacheInvalidation(store, tags, "hard");
    await store.tags.set("hard:a", 150, { ttl: 3 });
    await store.tags.set("hard:post%2F2", 200, { ttl: 1 });
    await store.tags.set("soft:a", 250);

    expect(await latest()).toBe(200);
    vi.advanceTimersByTime(1000);
    expect(await latest()).toBe(150);
    vi.advanceTimersByTime(2000);
    expect(await latest()).toBe(0);
  });

  it("keeps a hard invalidation effective when the stamp budget fills", async () => {
    const store = createMemoryPageCacheStore();
    await store.tags.set("hard:hidden", 100);
    await store.tags.set("soft:" + "x".repeat(1024 * 1024), 200);

    expect(
      await latestPageCacheInvalidation(store, ["hidden"], "hard"),
    ).toBeGreaterThanOrEqual(100);
    expect(
      await latestPageCacheInvalidation(store, ["unrelated", "new"], "hard"),
    ).toBe(200);
  });
});
