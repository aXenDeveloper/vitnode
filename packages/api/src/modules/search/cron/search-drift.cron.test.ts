import type { Context } from "hono";

import { afterEach, describe, expect, it, vi } from "vitest";

import { core_queue } from "@/database/queue";
import { core_search_index } from "@/database/search";
import { createMemoryDb } from "@/tests/memory-db";

import { queueSearchStoreFill } from "../lib/rebuild";
import { rebuildSearchIndexTask } from "../tasks/rebuild-index.task";
import { checkSearchDrift, SEARCH_DRIFT_GRACE_MS } from "./search-drift.cron";

const NOW = new Date("2026-12-18T12:00:00.000Z");

const indexRows = (itemType: string, documents: number) =>
  Array.from({ length: documents }, (_, index) => ({
    itemId: String(index + 1),
    itemType,
    pluginId: "@vitnode/example",
  }));

/**
 * A request context over an in-memory canonical table and queue, with an
 * engine that keeps its own store unless `canonical` says otherwise.
 */
const harness = ({
  canonical = false,
  engine = {},
  indexers = ["forum.topic", "forum.comment"],
  queue = [],
  rows = [],
}: {
  canonical?: boolean;
  /** Documents the engine holds per collection; missing means it cannot count. */
  engine?: Record<string, number>;
  indexers?: string[];
  queue?: object[];
  rows?: object[];
}) => {
  const memory = createMemoryDb([
    [core_search_index, rows],
    [core_queue, queue],
  ]);
  const dispatch = vi.fn(
    async () => await Promise.resolve({ deduplicated: false, id: 1 }),
  );
  const bulkIndex = vi.fn(async () => {});
  const clear = vi.fn(async () => {});
  const warn = vi.fn(async () => {});

  const services: Record<string, unknown> = {
    core: {
      searchIndexers: indexers.map(itemType => ({
        itemType,
        load: async () =>
          await Promise.resolve({ documents: [], itemsRead: 0 }),
        pluginId: "@vitnode/example",
      })),
    },
    db: memory.db,
    log: { warn },
    queue: { dispatch },
    search: {
      bulkIndex,
      clear,
      countCollections: async () =>
        await Promise.resolve(new Map(Object.entries(engine))),
      isCanonicalStorage: () => canonical,
    },
  };
  const c = { get: (key: string) => services[key] } as unknown as Context;

  return { c, clear, dispatch, warn };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("checkSearchDrift", () => {
  it("queues a delayed, conditional rebuild for each drifted collection", async () => {
    vi.useFakeTimers({ now: NOW });
    const { c, dispatch, warn } = harness({
      engine: { "forum.comment": 3, "forum.topic": 0 },
      rows: [...indexRows("forum.topic", 2), ...indexRows("forum.comment", 3)],
    });

    await checkSearchDrift(c);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      rebuildSearchIndexTask,
      { ifOutOfSync: true, itemType: "forum.topic" },
      {
        availableAt: new Date(NOW.getTime() + SEARCH_DRIFT_GRACE_MS),
        dedupeKey: "search-sync:forum.topic",
      },
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("forum.topic 0/2"),
    );
  });

  it("only logs new repairs when another collection is already queued", async () => {
    const { c, dispatch, warn } = harness({
      engine: { "forum.topic": 1, "forum.comment": 2 },
    });
    dispatch.mockResolvedValueOnce({ deduplicated: true, id: 1 });
    await checkSearchDrift(c);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("forum.comment 2/0"),
    );
    expect(warn).not.toHaveBeenCalledWith(
      expect.stringContaining("forum.topic"),
    );
  });

  it.each([
    ["the engine is the canonical table", { canonical: true }],
    ["the engine cannot count the collection", { engine: {} }],
    ["no indexer could rebuild the collection", { indexers: [] }],
  ])("leaves the collection alone when %s", async (_, options) => {
    const { c, dispatch, warn } = harness({
      engine: { "forum.topic": 0 },
      rows: indexRows("forum.topic", 2),
      ...options,
    });

    await checkSearchDrift(c);

    expect(dispatch).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("rebuild-search-index with ifOutOfSync", () => {
  it("rebuilds a collection that is still out of sync", async () => {
    const { c, clear } = harness({
      engine: { "forum.topic": 0 },
      rows: indexRows("forum.topic", 2),
    });

    await rebuildSearchIndexTask.handler(c as never, {
      ifOutOfSync: true,
      itemType: "forum.topic",
    });

    expect(clear).toHaveBeenCalledWith("forum.topic");
  });

  it("does nothing once the counts agree again", async () => {
    // The gap a save leaves between its canonical row and its engine document.
    const { c, clear } = harness({
      engine: { "forum.topic": 2 },
      rows: indexRows("forum.topic", 2),
    });

    await rebuildSearchIndexTask.handler(c as never, {
      ifOutOfSync: true,
      itemType: "forum.topic",
    });

    expect(clear).not.toHaveBeenCalled();
  });

  it("defers to a rebuild that is already queued", async () => {
    const { c, clear } = harness({
      engine: { "forum.topic": 0 },
      queue: [
        {
          dedupeKey: "search-rebuild:*",
          name: "rebuild-search-index",
          payload: {},
          pluginId: "@vitnode/core",
          status: "processing",
        },
      ],
      rows: indexRows("forum.topic", 2),
    });

    await rebuildSearchIndexTask.handler(c as never, {
      ifOutOfSync: true,
      itemType: "forum.topic",
    });

    expect(clear).not.toHaveBeenCalled();
  });
});

describe("queueSearchStoreFill", () => {
  it("queues one full rebuild when the canonical table has documents", async () => {
    const { c, dispatch } = harness({ rows: indexRows("forum.topic", 1) });

    await queueSearchStoreFill(c);

    expect(dispatch).toHaveBeenCalledWith(
      rebuildSearchIndexTask,
      {},
      { dedupeKey: "search-rebuild:*" },
    );
  });

  it.each([
    ["on a fresh install", {}],
    [
      "for an engine that reads the canonical table",
      { canonical: true, rows: indexRows("forum.topic", 1) },
    ],
  ])("queues nothing %s", async (_, options) => {
    const { c, dispatch } = harness(options);

    await queueSearchStoreFill(c);

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("never fails the request that created the store", async () => {
    const { c, dispatch } = harness({ rows: indexRows("forum.topic", 1) });
    dispatch.mockRejectedValueOnce(new Error("queue unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(queueSearchStoreFill(c)).resolves.toBeUndefined();
  });
});
