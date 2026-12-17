import { CacheModel, domainCacheOf } from "@vitnode/api/lib/cache";
import { MemoryCacheStore } from "@vitnode/api/lib/cache-memory";
import { Context } from "hono";
import { expect, it } from "vitest";

import {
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
