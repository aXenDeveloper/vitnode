import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import { core_site_navigation } from "@/database/site";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import {
  afterSiteNavigationSaved,
  loadPublicSiteNavigation,
  siteNavigationEtag,
  siteNavigationRevisionPointer,
  siteNavigationSnapshotCache,
} from "./site-navigation.server";

const DOCUMENT = {
  header: [
    {
      href: "/forum",
      id: "forum",
      label: [{ languageCode: "en", value: "Forum" }],
    },
  ],
  mobileBottomBar: [],
};

const navigationRow = (revision: number, document: null | object) => ({
  document,
  id: 1,
  revision,
  updatedAt: new Date(),
  updatedById: null,
});

/** A database that counts the queries it is asked to run. */
const countingDb = (rows: object[]) => {
  const memory = createMemoryDb([[core_site_navigation, rows]]);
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

const requestContext = (values: Record<string, unknown>): Context =>
  ({ get: (key: string) => values[key] }) as unknown as Context;

describe("loadPublicSiteNavigation", () => {
  it.each([
    ["published menus", navigationRow(3, DOCUMENT)],
    ["the inherit state", navigationRow(2, null)],
  ])("answers a warm cache of %s without a Postgres query", async (_, row) => {
    const cache = createTestCache();
    const { db, reads } = countingDb([row]);

    const cold = await loadPublicSiteNavigation(requestContext({ cache, db }));
    const coldReads = reads();
    const warm = await loadPublicSiteNavigation(requestContext({ cache, db }));

    expect(coldReads).toBe(1);
    expect(warm).toEqual(cold);
    expect(reads()).toBe(coldReads);
    expect(siteNavigationEtag(warm)).toBe(siteNavigationEtag(cold));
  });

  it("answers inherit at revision 0 with nothing saved", async () => {
    const { db } = countingDb([]);

    expect(await loadPublicSiteNavigation(requestContext({ db }))).toEqual({
      mode: "inherit",
      revision: 0,
    });
  });

  it("reads once per request", async () => {
    const { db, reads } = countingDb([navigationRow(1, DOCUMENT)]);
    const c = requestContext({ db });

    await Promise.all([
      loadPublicSiteNavigation(c),
      loadPublicSiteNavigation(c),
    ]);
    await loadPublicSiteNavigation(c);

    expect(reads()).toBe(1);
  });

  it("falls back to Postgres when the cache fails", async () => {
    const broken = {
      entry: () => ({
        delete: async () => await Promise.reject(new Error("down")),
        get: async () => await Promise.reject(new Error("down")),
        set: async () => await Promise.reject(new Error("down")),
        setIfMissing: async () => await Promise.reject(new Error("down")),
      }),
    };
    const { db } = countingDb([navigationRow(2, DOCUMENT)]);

    expect(
      await loadPublicSiteNavigation(requestContext({ cache: broken, db })),
    ).toMatchObject({ mode: "override", revision: 2 });
  });

  it("never lets a read older than the newest save become the served copy", async () => {
    const cache = createTestCache();
    // A save of revision 5 committed; this slow read still sees revision 4.
    await afterSiteNavigationSaved(requestContext({ cache }), {
      previous: 4,
      revision: 5,
    });
    const stale = countingDb([navigationRow(4, null)]);
    await loadPublicSiteNavigation(requestContext({ cache, db: stale.db }));

    expect(await cache.entry(siteNavigationRevisionPointer).get()).toBe(5);

    const fresh = countingDb([navigationRow(5, DOCUMENT)]);
    expect(
      await loadPublicSiteNavigation(requestContext({ cache, db: fresh.db })),
    ).toMatchObject({ mode: "override", revision: 5 });
  });

  it("moves readers to the new revision after a save and drops the old snapshot", async () => {
    const cache = createTestCache();
    const before = countingDb([navigationRow(1, DOCUMENT)]);
    await loadPublicSiteNavigation(requestContext({ cache, db: before.db }));

    await afterSiteNavigationSaved(requestContext({ cache }), {
      previous: 1,
      revision: 2,
    });

    expect(await cache.entry(siteNavigationSnapshotCache, 1).get()).toBe(
      undefined,
    );
    const after = countingDb([navigationRow(2, null)]);
    expect(
      await loadPublicSiteNavigation(requestContext({ cache, db: after.db })),
    ).toEqual({ mode: "inherit", revision: 2 });
  });

  it("serves the configured menus when the stored document no longer reads", async () => {
    const { db } = countingDb([navigationRow(3, { header: "broken" })]);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {
      // Expected: the unreadable row is reported once.
    });

    expect(await loadPublicSiteNavigation(requestContext({ db }))).toEqual({
      mode: "inherit",
      revision: 3,
    });
    consoleError.mockRestore();
  });
});
