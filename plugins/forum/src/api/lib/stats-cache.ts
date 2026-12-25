import type { Context } from "hono";

import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

import { defineCacheEntry } from "@/api/builders";

/**
 * A safety net, not the freshness mechanism: every write that can move a count
 * moves the generation (see `./events.ts`), so this only bounds how long a
 * change that slipped past the listeners - a row edited in SQL, a scheduled
 * `publishedAt` coming due - can stay invisible.
 */
export const FORUM_STATS_CACHE_TTL_SECONDS = 300;

/**
 * The current stats generation. Stored under the forum plugin whichever
 * context moves it - the listeners also run on core approvals and moderation
 * routes. A missing stamp starts a fresh generation rather than an old one, so
 * losing it costs a cold read, never a stale one.
 */
const forumStatsGenerationCache = defineCacheEntry({
  name: "stats.generation",
  version: 1,
  schema: z.string().min(1),
  ttlSeconds: 24 * 60 * 60,
});

const forumCount = z.object({
  forumId: z.number().int(),
  value: z.number().int(),
});

/**
 * Public topic and comment counts per forum, and each forum's newest topic and
 * newest comment.
 */
export const forumStatsCache = defineCacheEntry({
  name: "stats.forums",
  version: 4,
  key: (generation: string) => [generation],
  schema: z.object({
    commentCounts: z.array(forumCount),
    latestComments: z.array(
      z.object({
        forumId: z.number().int(),
        id: z.number().int(),
        publishedAt: z.iso.datetime().nullable(),
        topicId: z.number().int(),
        topicSlug: z.string(),
        topicTitle: z.string(),
      }),
    ),
    latest: z.array(
      z.object({
        forumId: z.number().int(),
        id: z.number().int(),
        publishedAt: z.iso.datetime().nullable(),
        slug: z.string(),
        title: z.string(),
      }),
    ),
    topicCounts: z.array(
      forumCount.extend({ coverId: z.number().int().nullable() }),
    ),
  }),
  ttlSeconds: FORUM_STATS_CACHE_TTL_SECONDS,
});

/**
 * Public comment count and last public comment time per topic, for one sorted
 * set of unique topic ids (hashed into the key).
 */
export const topicStatsCache = defineCacheEntry({
  name: "stats.topics",
  version: 1,
  key: (generation: string, topicIds: readonly number[]) => [
    generation,
    createHash("sha256").update(topicIds.join(",")).digest("base64url"),
  ],
  schema: z.array(
    z.object({
      commentCount: z.number().int(),
      lastCommentAt: z.iso.datetime().nullable(),
      topicId: z.number().int(),
    }),
  ),
  ttlSeconds: FORUM_STATS_CACHE_TTL_SECONDS,
});

const pinGenerationCache = defineCacheEntry({
  name: "feed.pins",
  version: 1,
  key: (forumId: number) => [forumId],
  schema: z.string().min(1),
  ttlSeconds: 24 * 60 * 60,
});

const currentGeneration = async (stamp: {
  get: () => Promise<string | undefined>;
  setIfMissing: (value: string) => Promise<string>;
}): Promise<string> =>
  (await stamp.get()) ?? (await stamp.setIfMissing(randomUUID()));

/** The generation every stats entry is read under. */
export const readForumStatsGeneration = async (c: Context): Promise<string> =>
  await currentGeneration(c.get("cache").entry(forumStatsGenerationCache));

/** Pin order matters only to one forum's feed. */
export const readForumPinGeneration = async (
  c: Context,
  forumId: number,
): Promise<string> =>
  await currentGeneration(c.get("cache").entry(pinGenerationCache, forumId));

/** A pin changes no counts, global rankings or other forums' feeds. */
export const invalidateForumPins = async (
  c: Context,
  forumId: number,
): Promise<void> => {
  await c.get("cache").entry(pinGenerationCache, forumId).set(randomUUID());
};

/**
 * Expires every cached forum and topic stat at once.
 *
 * A single write rather than a key scan: one new comment changes its topic's
 * row, its forum's row and every cached topic page that lists it, which is
 * more keys than are worth finding. The orphaned entries fall out on their TTL.
 * The stamp is random rather than a timestamp so skewed clocks between
 * instances can never point reads back at an older generation.
 */
export const invalidateForumStats = async (c: Context): Promise<void> => {
  await c.get("cache").entry(forumStatsGenerationCache).set(randomUUID());
};

/**
 * {@link invalidateForumStats} for a caller that has to know it worked: a
 * cache write that failed is otherwise silent. Safe to call at the same time
 * as other writes: whichever stamp stays is newer than this call.
 *
 * @throws When the stamp hasn't moved, so readers may still get older stats.
 */
export const expireForumStats = async (c: Context): Promise<void> => {
  const stamp = c.get("cache").entry(forumStatsGenerationCache);
  let before = await stamp.get();

  // Without a stamp to compare with, somebody else's can't be told from an old
  // one that failed to load, so it is only trusted once it has moved again.
  for (let attempt = 0; attempt < 2; attempt++) {
    const generation = randomUUID();
    await stamp.set(generation);
    const current = await stamp.get();
    if (current === generation) return;
    if (before !== undefined && current !== undefined && current !== before) {
      return;
    }
    before = current;
  }

  throw new Error("The forum statistics could not be expired.");
};
