import { describe, expect, it } from "vitest";

import { type SearchIndexerConfig, SearchModel } from "@/models/search";

import { searchStatusDebugAdminRoute } from "./search-status.route";

interface IndexedRow {
  indexed: number;
  itemType: string;
  lastIndexedAt: Date | null;
  pluginId: null | string;
}

interface Collection {
  engineDocuments: null | number;
  hasIndexer: boolean;
  indexed: number;
  itemType: string;
  pluginId: string;
  total: null | number;
}

const indexer = (
  itemType: string,
  pluginId: string,
  total?: number,
): SearchIndexerConfig => ({
  itemType,
  ...(total === undefined
    ? {}
    : { count: async () => await Promise.resolve(total) }),
  load: async () => await Promise.resolve({ documents: [], itemsRead: 0 }),
  pluginId,
});

const harness = ({
  engineCount,
  indexers = [],
  languages = [],
  rows = [],
}: {
  /** An engine with its own store; omitted, the engine is the canonical table. */
  engineCount?: (itemType: string) => Promise<number>;
  indexers?: SearchIndexerConfig[];
  languages?: {
    documents: number;
    itemType: string;
    languageCode: string;
    lastIndexedAt: Date | null;
  }[];
  rows?: IndexedRow[];
} = {}) => {
  const results: unknown[][] = [rows, languages];
  let call = 0;

  const chain = (value: unknown[]) => {
    const builder: Record<string, unknown> = {};
    for (const op of ["from", "groupBy", "where", "orderBy", "limit"]) {
      builder[op] = () => builder;
    }
    builder.then = async <TResult>(resolve: (rows: unknown[]) => TResult) =>
      await Promise.resolve(value).then(resolve);

    return builder;
  };

  const db = {
    select: () => {
      const value = results[call] ?? [];
      call++;

      return chain(value);
    },
  };

  let body: undefined | { collections: Collection[] };

  const search = new SearchModel({
    get: () => ({
      search: {
        adapter: {
          name: engineCount ? "elasticsearch" : "postgres",
          capabilities: { canonicalStorage: engineCount === undefined },
          count: async (_c: unknown, { itemType }: { itemType: string }) =>
            await engineCount?.(itemType),
        },
      },
    }),
  } as never);
  const c = {
    get: (key: string) => {
      if (key === "db") return db;
      if (key === "search") return search;
      if (key === "core") {
        return { hasCronAdapter: true, searchIndexers: indexers };
      }

      return undefined;
    },
    json: (value: { collections: Collection[] }) => {
      body = value;

      return new Response();
    },
  };

  return {
    collections: async (): Promise<Collection[]> => {
      await searchStatusDebugAdminRoute.handler(c);

      if (!body) throw new Error("The handler returned no body.");

      return body.collections;
    },
  };
};

const indexedRow = (
  itemType: string,
  pluginId: null | string,
  indexed: number,
): IndexedRow => ({ indexed, itemType, lastIndexedAt: null, pluginId });

describe("search status collection ownership", () => {
  it("keeps registered types first and each locale in query order without leaking grouping keys", async () => {
    const en = { languageCode: "en", documents: 7, lastIndexedAt: null };
    const pl = { languageCode: "pl", documents: 1, lastIndexedAt: null };
    const { collections } = harness({
      indexers: [indexer("blog", "owner"), indexer("empty", "owner")],
      rows: [indexedRow("old", "past", 1), indexedRow("blog", "owner", 7)],
      languages: [
        { ...en, itemType: "blog" },
        { ...pl, itemType: "old" },
        { ...pl, itemType: "blog" },
      ],
    });
    const result = await collections();
    expect(result.map(item => item.itemType)).toEqual(["blog", "empty", "old"]);
    expect(result).toEqual([
      expect.objectContaining({ languages: [en, pl] }),
      expect.objectContaining({ languages: [] }),
      expect.objectContaining({ languages: [pl] }),
    ]);
  });

  it("uses the registered indexer's plugin", async () => {
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example", 3)],
      rows: [indexedRow("example.article", "@vitnode/example", 3)],
    });

    await expect(collections()).resolves.toEqual([
      expect.objectContaining({
        hasIndexer: true,
        indexed: 3,
        itemType: "example.article",
        pluginId: "@vitnode/example",
        total: 3,
      }),
    ]);
  });

  it("falls back to the stored owner when no indexer is registered", async () => {
    // No rebuild indexer, for any reason - never registered, or its plugin is
    // gone - but the rows still say who wrote them. Reassigning them to core
    // would be a lie.
    const { collections } = harness({
      rows: [indexedRow("example.article", "@vitnode/example", 3)],
    });

    const [collection] = await collections();

    expect(collection.pluginId).toBe("@vitnode/example");
    expect(collection.hasIndexer).toBe(false);
    // No indexer to ask for a source count, so there is none to report.
    expect(collection.total).toBeNull();
  });

  it("reports `unknown` when neither source names an owner", async () => {
    const { collections } = harness({
      rows: [indexedRow("mystery.item", null, 2)],
    });

    const [collection] = await collections();

    expect(collection.pluginId).toBe("unknown");
  });

  it("treats a blank stored owner as unknown", async () => {
    const { collections } = harness({
      rows: [indexedRow("mystery.item", "   ", 2)],
    });

    const [collection] = await collections();

    expect(collection.pluginId).toBe("unknown");
  });

  it("keeps the registered owner when the stored one disagrees", async () => {
    // The next rebuild rewrites the rows, so the live indexer is canonical.
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example", 3)],
      rows: [indexedRow("example.article", "@vitnode/old-example", 3)],
    });

    const [collection] = await collections();

    expect(collection.pluginId).toBe("@vitnode/example");
  });

  it("keeps an over-indexed collection with no indexer truthful", async () => {
    // The regression: `total` used to fall back to `indexed`, so a collection
    // with no indexer reported 11/11 and read as fully indexed. There is no
    // source to count, so there is no total - and it must still not be called
    // core.
    const { collections } = harness({
      rows: [indexedRow("example.article", "@vitnode/example", 11)],
    });

    await expect(collections()).resolves.toEqual([
      expect.objectContaining({
        hasIndexer: false,
        indexed: 11,
        pluginId: "@vitnode/example",
        total: null,
      }),
    ]);
  });

  it("reports the real counts of an over-indexed registered collection", async () => {
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example", 9)],
      rows: [indexedRow("example.article", "@vitnode/example", 11)],
    });

    const [collection] = await collections();

    // Neither number is rewritten to hide the extra documents, so the AdminCP
    // still reads this as stale.
    expect(collection).toMatchObject({
      hasIndexer: true,
      indexed: 11,
      pluginId: "@vitnode/example",
      total: 9,
    });
  });

  it("lists a registered collection with nothing indexed yet", async () => {
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example", 5)],
    });

    await expect(collections()).resolves.toEqual([
      expect.objectContaining({
        hasIndexer: true,
        indexed: 0,
        pluginId: "@vitnode/example",
        total: 5,
      }),
    ]);
  });

  it("reports an indexer with no `count` against the indexed total", async () => {
    // `count` is optional, and leaving it out is documented as "assume covered".
    // That is still a registered collection, so `hasIndexer` stays true.
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example")],
      rows: [indexedRow("example.article", "@vitnode/example", 4)],
    });

    const [collection] = await collections();

    expect(collection).toMatchObject({
      hasIndexer: true,
      indexed: 4,
      total: 4,
    });
  });

  it("does not infer an indexer from a stored owner", async () => {
    // The rule the field exists for: rows knowing who wrote them says nothing
    // about whether a rebuild indexer is registered. It says nothing the other
    // way either - a plugin may be installed, active, and writing live.
    const { collections } = harness({
      rows: [indexedRow("example.article", "@vitnode/example", 3)],
    });

    const [collection] = await collections();

    expect(collection.pluginId).toBe("@vitnode/example");
    expect(collection.hasIndexer).toBe(false);
  });
});

describe("search status engine counts", () => {
  it("leaves the engine count out when the engine is the canonical table", async () => {
    const { collections } = harness({
      indexers: [indexer("example.article", "@vitnode/example", 3)],
      rows: [indexedRow("example.article", "@vitnode/example", 3)],
    });

    const [collection] = await collections();

    expect(collection.engineDocuments).toBeNull();
  });

  it.each([
    ["the engine's own count", async () => await Promise.resolve(0), 0],
    [
      "unknown when the count fails",
      async () => await Promise.reject(new Error("index missing")),
      null,
    ],
  ])(
    "reports %s for an engine with its own store",
    async (_, count, expected) => {
      // The case this exists for: the canonical table is full, the engine's
      // index was created later and is empty, and only its own count says so.
      const { collections } = harness({
        engineCount: count,
        indexers: [indexer("example.article", "@vitnode/example", 3)],
        rows: [indexedRow("example.article", "@vitnode/example", 3)],
      });

      const [collection] = await collections();

      expect(collection).toMatchObject({
        engineDocuments: expected,
        indexed: 3,
        total: 3,
      });
    },
  );
});
