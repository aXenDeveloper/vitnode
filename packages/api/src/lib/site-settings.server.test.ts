import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import { core_files } from "@/database/files";
import { core_site_settings } from "@/database/site";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import {
  afterSiteSettingsSaved,
  loadPublicSiteSettings,
  siteSettingsCache,
} from "./site-settings.server";

const settingsRow = (revision: number, siteName: string) => ({
  id: 1,
  overrides: { siteName },
  revision,
  updatedAt: new Date(),
});

/** A database that counts the queries it is asked to run. */
const countingDb = (rows: object[]) => {
  const memory = createMemoryDb([
    [core_site_settings, rows],
    [core_files, []],
  ]);
  let reads = 0;
  const db = {
    ...memory.db,
    select: (...args: Parameters<typeof memory.db.select>) => {
      reads += 1;

      return memory.db.select(...args);
    },
  };

  return { db, memory, reads: () => reads };
};

const requestContext = (values: Record<string, unknown>): Context => {
  const all: Record<string, unknown> = {
    core: { metadata: { title: "API" } },
    ...values,
  };

  return { get: (key: string) => all[key] } as unknown as Context;
};

describe("loadPublicSiteSettings", () => {
  it("answers a warm cache without a Postgres query", async () => {
    const cache = createTestCache();
    const { db, reads } = countingDb([settingsRow(3, "Cached")]);

    const cold = await loadPublicSiteSettings(requestContext({ cache, db }));
    const coldReads = reads();
    const warm = await loadPublicSiteSettings(requestContext({ cache, db }));

    expect(cold).toEqual({ siteName: "Cached", version: "3" });
    expect(coldReads).toBeGreaterThan(0);
    expect(warm).toEqual(cold);
    expect(reads()).toBe(coldReads);
  });

  it("caches the state with nothing saved too", async () => {
    const cache = createTestCache();
    const { db, reads } = countingDb([]);

    await loadPublicSiteSettings(requestContext({ cache, db }));
    const coldReads = reads();

    expect(await loadPublicSiteSettings(requestContext({ cache, db }))).toEqual(
      {
        version: "0",
      },
    );
    expect(reads()).toBe(coldReads);
  });

  it("reads once per request", async () => {
    const { db, reads } = countingDb([settingsRow(1, "Once")]);
    const c = requestContext({ db });

    await Promise.all([loadPublicSiteSettings(c), loadPublicSiteSettings(c)]);
    const first = reads();
    await loadPublicSiteSettings(c);

    expect(reads()).toBe(first);
  });

  it("falls back to Postgres when the cache fails", async () => {
    const broken = {
      entry: () => ({
        delete: async () => await Promise.reject(new Error("down")),
        get: async () => await Promise.reject(new Error("down")),
        set: async () => await Promise.reject(new Error("down")),
      }),
    };
    const { db } = countingDb([settingsRow(2, "From Postgres")]);

    expect(
      await loadPublicSiteSettings(requestContext({ cache: broken, db })),
    ).toEqual({ siteName: "From Postgres", version: "2" });
  });

  it("never stores a read older than the newest save", async () => {
    const cache = createTestCache();
    // A save of revision 5 committed; this read still sees revision 4.
    await afterSiteSettingsSaved(requestContext({ cache }), 5);
    const { db } = countingDb([settingsRow(4, "Old")]);

    await loadPublicSiteSettings(requestContext({ cache, db }));

    expect(await cache.entry(siteSettingsCache).get()).toBeUndefined();
  });

  it("drops the cached snapshot after a save", async () => {
    const cache = createTestCache();
    const { db } = countingDb([settingsRow(1, "Before")]);
    await loadPublicSiteSettings(requestContext({ cache, db }));

    await afterSiteSettingsSaved(requestContext({ cache }), 2);

    expect(await cache.entry(siteSettingsCache).get()).toBeUndefined();
  });
});
