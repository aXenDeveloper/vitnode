import { CacheModel, domainCacheOf } from "@vitnode/api/lib/cache";
import { MemoryCacheStore } from "@vitnode/api/lib/cache-memory";
import { Context } from "hono";
import { expect, it, vi } from "vitest";

import {
  expireForumStats,
  invalidateForumPins,
  readForumPinGeneration,
  readForumStatsGeneration,
} from "./stats-cache";

it("invalidates only one forum's feed order on a pin change", async () => {
  const c = new Context(new Request("https://example.test/"));
  c.set(
    "cache",
    domainCacheOf(new CacheModel(null, c, new MemoryCacheStore())),
  );
  const stats = await readForumStatsGeneration(c);
  const forum = await readForumPinGeneration(c, 1);
  const other = await readForumPinGeneration(c, 2);

  await invalidateForumPins(c, 1);

  expect(await readForumPinGeneration(c, 1)).not.toBe(forum);
  expect(await readForumPinGeneration(c, 2)).toBe(other);
  expect(await readForumStatsGeneration(c)).toBe(stats);
});

it("moves every reader to new stats, and says so when it can't", async () => {
  const c = new Context(new Request("https://example.test/"));
  const store = new MemoryCacheStore();
  c.set("cache", domainCacheOf(new CacheModel(null, c, store)));
  const before = await readForumStatsGeneration(c);

  await expireForumStats(c);
  const after = await readForumStatsGeneration(c);
  expect(after).not.toBe(before);

  // The app runs several maintenance tasks at once, on a cold cache too. Each
  // one replaces the stamp of the others, which expires the same stats.
  store.deleteByPrefix("");
  await Promise.all(Array.from({ length: 5 }, async () => expireForumStats(c)));
  const settled = await readForumStatsGeneration(c);
  expect(settled).not.toBe(after);

  // A cache write that fails is silent everywhere else.
  vi.spyOn(store, "set").mockReturnValue(false);
  await expect(expireForumStats(c)).rejects.toThrow("could not be expired");
  expect(await readForumStatsGeneration(c)).toBe(settled);
});
