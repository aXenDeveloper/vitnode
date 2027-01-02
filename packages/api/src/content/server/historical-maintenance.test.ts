import type { Table } from "drizzle-orm";

import { eq, getTableName, inArray } from "drizzle-orm";
import { camelCase } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SearchDocument, SearchProviderApiPlugin } from "@/models/search";
import type {
  ImportInstallation,
  ImportWorld,
} from "@/tests/historical-import";

import { core_audit_logs } from "@/database/audit";
import {
  core_content_revisions,
  core_content_slug_history,
} from "@/database/content";
import { core_files } from "@/database/files";
import { core_mentions } from "@/database/mentions";
import { core_queue } from "@/database/queue";
import { core_search_index, core_search_popularity } from "@/database/search";
import { SearchDocumentsRejectedError } from "@/models/search";
import { deleteExpiredQueueTasks } from "@/modules/queue/lib/process-queue-tasks";
import { queueSearchRebuild } from "@/modules/search/lib/rebuild";
import {
  configurePageCacheStore,
  resetPageCacheStore,
} from "@/page-cache/store.server";
import {
  createImportInstallation,
  IMPORT_BOARD,
  IMPORT_FILE,
  IMPORT_PLUGIN_ID,
  importReplies,
  importTopics,
  MEMBER,
  mentioning,
  watchTransactions,
} from "@/tests/historical-import";

import type { ContentHistoricalMaintenance } from "./historical-effects";
import type { ContentMaintenanceHandler } from "./historical-maintenance";
import type { ContentDatabase } from "./service";

import { CONTENT_SYSTEM_ACTOR } from "./actor";
import {
  contentHistoricalMaintenanceTasks,
  dispatchContentHistoricalMaintenance,
  runContentHistoricalMaintenance,
} from "./historical-maintenance";
import {
  bindContentAttachment,
  resolveContentAttachmentNode,
  setContentHistoricalAttribution,
} from "./provenance";

const { AUTHOR, FAN, MODERATOR, WATCHER } = MEMBER;
const TOPIC = importTopics.definition.id;
const REPLY = importReplies.definition.id;
const NOW = new Date("2026-11-11T10:00:00.000Z");
const OLD = new Date("2014-06-01T12:30:00.000Z");
const PUBLIC = { createdAt: OLD, publishedAt: OLD };
const MINUTE = 60_000;
const actor = CONTENT_SYSTEM_ACTOR;
const by = (userId: number) => ({ type: "api", userId }) as const;

/** What a host keeps about its own import: one row per source record. */
const archive_records = camelCase.table("test_archive_records", t => ({
  key: t.varchar({ length: 100 }).primaryKey(),
  targetId: t.varchar({ length: 64 }),
  taskId: t.integer(),
}));
/** The work of records whose host has no running app to hand it to. */
const archive_work = camelCase.table("test_archive_work", t => ({
  id: t.serial().primaryKey(),
  done: t.boolean().notNull().default(false),
  item: t.jsonb().$type<ContentHistoricalMaintenance>().notNull(),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  // What a worker logs about a failed task goes to the console as well.
  vi.spyOn(console, "error").mockReturnValue(undefined);
  vi.spyOn(console, "warn").mockReturnValue(undefined);
});

afterEach(() => {
  resetPageCacheStore();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A search engine beside the table, as Elasticsearch is. */
const createEngine = () => {
  const bulkIndex = vi.fn<SearchProviderApiPlugin["bulkIndex"]>(
    async () => await Promise.resolve(),
  );
  const nothing = async () => await Promise.resolve();

  return {
    bulkIndex,
    engine: {
      bulkIndex,
      clear: nothing,
      delete: nothing,
      index: nothing,
      name: "spy",
      search: async () =>
        await Promise.resolve({
          edges: [],
          pageInfo: { endCursor: null, hasNextPage: false },
          totalCount: 0,
        } as never),
    } satisfies SearchProviderApiPlugin,
  };
};

/** Counts how often the plugin was asked, and fails when told to. */
const createStats = () => {
  const refresh = vi.fn<ContentMaintenanceHandler["refresh"]>(
    async () => await Promise.resolve(),
  );
  const handler: ContentMaintenanceHandler = {
    contentTypeIds: [TOPIC, REPLY],
    name: "stats",
    refresh,
  };

  return { handler, refresh };
};

const open = (options: Parameters<typeof createImportInstallation>[0] = {}) => {
  const { bulkIndex, engine } = createEngine();
  const { handler, refresh } = createStats();

  return {
    bulkIndex,
    refresh,
    site: createImportInstallation({
      maintenance: [handler],
      searchEngine: engine,
      ...options,
    }),
  };
};

const importTopic = async (
  { topics }: ImportWorld,
  title: string,
  { tx }: { tx?: ContentDatabase } = {},
) =>
  await topics.createHistorical(
    { author: AUTHOR, board: IMPORT_BOARD, body: mentioning([FAN]), title },
    { actor, state: PUBLIC, tx },
  );

const indexed = ({ memory }: ImportInstallation) =>
  memory
    .rows(core_search_index)
    .map(({ isHidden, isPublic, title }) => [
      title,
      isPublic ? "public" : isHidden ? "hidden" : "private",
    ]);

const titlesIn = (site: ImportInstallation) =>
  indexed(site).map(([title]) => title);

const tasksIn = ({ memory }: ImportInstallation) =>
  memory
    .rows(core_queue)
    .filter(({ name }) => name === "content-historical-maintenance");

const tick = (ms: number) => {
  vi.setSystemTime(Date.now() + ms);
};

const outcomes = (
  results: Awaited<ReturnType<typeof runContentHistoricalMaintenance>>,
) => results.map(({ code, status, work }) => [work, status, code]);

interface SourceRecord {
  file?: number;
  key: string;
  text: string;
  /** The key of its topic. A topic has none. */
  topic?: string;
}

/**
 * Writes a unit the way the guide tells a host to: claimed, written, named,
 * confirmed, mapped and handed over in one transaction.
 */
const importUnit = async (
  world: ImportWorld,
  unit: SourceRecord[],
  { fail = false } = {},
): Promise<string[]> =>
  await world.db.transaction(async tx => {
    const { c } = world;
    const claimed = await tx
      .insert(archive_records)
      .values(unit.map(({ key }) => ({ key })))
      .onConflictDoNothing()
      .returning({ key: archive_records.key });
    const created: {
      key: string;
      maintenance: ContentHistoricalMaintenance;
    }[] = [];

    for (const { file, key, text, topic } of unit) {
      if (!claimed.some(row => row.key === key)) continue;
      const node =
        file === undefined
          ? null
          : await resolveContentAttachmentNode(c, tx, file);
      const body = mentioning([FAN], {
        nodes: node?.status === "ready" ? [node.node] : [],
        text,
      });
      const options = { actor, state: PUBLIC, tx };
      let outcome;
      if (topic === undefined) {
        outcome = await world.topics.createHistorical(
          { board: IMPORT_BOARD, body, title: text },
          options,
        );
      } else {
        const [target] = await tx
          .select({ id: archive_records.targetId })
          .from(archive_records)
          .where(eq(archive_records.key, topic));
        outcome = await world.replies.createHistorical(
          { body, topic: Number(target.id) },
          options,
        );
      }
      const { maintenance, row } = outcome;
      const target = {
        contentTypeId: maintenance.contentTypeId,
        itemId: row.id,
      };
      await setContentHistoricalAttribution(
        c,
        tx,
        { ...target, field: "author" },
        { name: "Kasia", type: "guest" },
      );
      if (file !== undefined) {
        await bindContentAttachment(c, tx, { ...target, field: "body" }, file);
      }
      await tx
        .update(archive_records)
        .set({ targetId: maintenance.itemId })
        .where(eq(archive_records.key, key));
      created.push({ key, maintenance });
    }

    const tasks = await dispatchContentHistoricalMaintenance(
      c,
      created.map(({ maintenance }) => maintenance),
      { tx },
    );
    for (const { items, taskId } of tasks) {
      await tx
        .update(archive_records)
        .set({ taskId })
        .where(
          inArray(
            archive_records.targetId,
            items.map(({ itemId }) => itemId),
          ),
        );
    }

    if (fail) throw new Error("the host failed");

    return created.map(({ key }) => key);
  });

const { attributions, fileBindings } = importReplies.provenanceTables;
if (!attributions || !fileBindings) {
  throw new Error("Replies keep both side tables.");
}
const UNIT_TABLES: Table[] = [
  importTopics.table,
  importReplies.table,
  attributions,
  fileBindings,
  core_mentions,
  core_content_revisions,
  core_content_slug_history,
  core_audit_logs,
  core_queue,
  archive_records,
];
const countsIn = ({ memory }: ImportInstallation) =>
  Object.fromEntries(
    UNIT_TABLES.map(table => [getTableName(table), memory.rows(table).length]),
  );

const DISCUSSION: SourceRecord[] = [
  { key: "topic:1", text: "Which tent" },
  {
    file: IMPORT_FILE,
    key: "reply:1",
    text: "Take this one",
    topic: "topic:1",
  },
];

describe("a unit of several records", () => {
  it("is stored whole or not at all, once however often it is sent", async () => {
    const { site } = open();
    // The reply is written before its file turns out not to be private.
    const setVisibility = async (visibility: string) => {
      await (site.memory.db as unknown as ImportWorld["db"])
        .update(core_files)
        .set({ visibility: visibility as "private" })
        .where(eq(core_files.id, IMPORT_FILE));
    };
    await setVisibility("public");

    await expect(
      site.script(async world => await importUnit(world, DISCUSSION)),
    ).rejects.toMatchObject({ code: "CONTENT_PROVENANCE_FILE_NOT_PRIVATE" });
    expect(new Set(Object.values(countsIn(site)))).toEqual(new Set([0]));

    // Everything is written, its task included, when the host's own code fails.
    await setVisibility("private");
    await expect(
      site.script(
        async world => await importUnit(world, DISCUSSION, { fail: true }),
      ),
    ).rejects.toThrow("the host failed");
    expect(new Set(Object.values(countsIn(site)))).toEqual(new Set([0]));

    await expect(
      site.script(async world => await importUnit(world, DISCUSSION)),
    ).resolves.toEqual(["topic:1", "reply:1"]);
    const stored = countsIn(site);
    expect(stored).toMatchObject({
      [getTableName(archive_records)]: 2,
      [getTableName(core_queue)]: 1,
      [getTableName(fileBindings)]: 1,
      [getTableName(importReplies.table)]: 1,
      [getTableName(importTopics.table)]: 1,
    });

    await expect(
      site.script(async world => await importUnit(world, DISCUSSION)),
    ).resolves.toEqual([]);
    expect(countsIn(site)).toEqual(stored);
  });

  it("sends every statement through the caller's transaction", async () => {
    const { database, outside } = watchTransactions();
    const { site } = open({ database });

    await site.script(async world => {
      await importUnit(world, DISCUSSION);
      expect(outside).toEqual([]);

      // The same watch does notice a statement that isn't in it.
      await world.db.transaction(async () => {
        await importTopic(world, "Outside").catch(() => undefined);
      });
      expect(outside).not.toEqual([]);
    });
  });

  it("can end between two commits and go on with uneven units", async () => {
    const { site } = open();
    const source = Array.from({ length: 5 }, (_, index) => ({
      key: `topic:${index}`,
      text: `Topic ${index}`,
    }));
    const importAll = async (size: number, stop?: AbortController) => {
      const created: string[][] = [];
      await site.script(async world => {
        for (let start = 0; start < source.length; start += size) {
          stop?.signal.throwIfAborted();
          created.push(
            await importUnit(world, source.slice(start, start + size)),
          );
          stop?.abort();
        }
      });

      return created;
    };

    await expect(importAll(2, new AbortController())).rejects.toThrow(
      "aborted",
    );
    expect(site.memory.rows(importTopics.table)).toHaveLength(2);

    // The unit of 3 that was half known only adds what is missing.
    expect(await importAll(3)).toEqual([["topic:2"], ["topic:3", "topic:4"]]);
    expect(
      tasksIn(site).map(
        ({ payload }) => (payload as { items: unknown[] }).items.length,
      ),
    ).toEqual([2, 1, 2]);

    await site.startApp().work();
    expect(indexed(site)).toHaveLength(5);
  });

  it("hands over at most 100 records per task, and none without work", async () => {
    const { site } = open();

    await site.script(async ({ c }) => {
      const item = (itemId: number): ContentHistoricalMaintenance => ({
        contentTypeId: TOPIC,
        itemId: String(itemId),
        pluginId: "@vitnode/example",
        v: 1,
        work: ["search"],
      });
      const items = Array.from({ length: 205 }, (_, index) => item(index + 1));

      const tasks = await dispatchContentHistoricalMaintenance(c, [
        { ...item(999), work: [] },
        ...items,
      ]);

      expect(tasks.map(task => task.items.length)).toEqual([100, 100, 5]);
      expect(tasks.flatMap(task => task.items)).toEqual(items);
    });
  });
});

describe("work that was left when the script ended", () => {
  it("is done by the app for the records as they are now, quietly", async () => {
    const { bulkIndex, refresh, site } = open();
    const ids = await site.script(async world => {
      const stored = await world.db.transaction(async tx => {
        const edited = await importTopic(world, "Edited", { tx });
        const hidden = await importTopic(world, "Hidden", { tx });
        const deleted = await importTopic(world, "Deleted", { tx });
        await dispatchContentHistoricalMaintenance(
          world.c,
          [edited, hidden, deleted].map(({ maintenance }) => maintenance),
          { tx },
        );

        return { deleted, edited, hidden };
      });
      const id = (name: keyof typeof stored) => stored[name].row.id;

      return {
        deleted: id("deleted"),
        edited: id("edited"),
        hidden: id("hidden"),
      };
    });
    // Before the app gets to it, people have changed all three.
    await site.script(async ({ topics }) => {
      const options = { actor: by(MODERATOR) };
      await topics.update(
        ids.edited,
        { title: "Edited by a person" },
        { ...options, expectedVersion: 1 },
      );
      await topics.hide(ids.hidden, options);
      await topics.delete(ids.deleted, { ...options, expectedVersion: 1 });
    });
    const before = site.memory.rows(importTopics.table);
    const queued = site.memory.rows(core_queue).map(({ id }) => id);
    expect(indexed(site)).toEqual([]);

    await site.startApp().work();

    expect(tasksIn(site)).toMatchObject([
      { attempts: 1, lastError: null, status: "completed" },
    ]);
    expect(indexed(site)).toEqual([
      ["Edited by a person", "public"],
      ["Hidden", "hidden"],
    ]);
    expect(refresh).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      contentTypeId: TOPIC,
      itemIds: [ids.edited, ids.hidden, ids.deleted].map(String),
    });
    // The records stay as people left them, and nobody hears about it.
    expect(site.memory.rows(importTopics.table)).toEqual(before);
    expect(site.spies.events).toEqual([]);
    expect(site.spies.email).not.toHaveBeenCalled();
    expect(site.memory.rows(core_queue).map(({ id }) => id)).toEqual(queued);
    expect(site.memory.rows(core_search_popularity)).toEqual([]);
    expect(bulkIndex).toHaveBeenCalledOnce();
  });

  it("can be kept by the host, which repeats only what isn't done", async () => {
    const { bulkIndex, refresh, site } = open();
    // The commit is the last thing this script does.
    await site.script(async world => {
      await world.db.transaction(async tx => {
        const { maintenance } = await importTopic(world, "Kept", { tx });
        await tx.insert(archive_work).values(
          maintenance.work.map(work => ({
            item: { ...maintenance, work: [work] },
          })),
        );
      });
    });
    bulkIndex.mockRejectedValueOnce(new Error("engine down"));

    const recover = async () =>
      await site.script(async ({ c, db }) => {
        const rows = await db
          .select()
          .from(archive_work)
          .where(eq(archive_work.done, false));
        const results = await runContentHistoricalMaintenance(
          c,
          rows.map(({ item }) => item),
        );
        for (const [index, { status }] of results.entries()) {
          if (status !== "completed") continue;
          await db
            .update(archive_work)
            .set({ done: true })
            .where(eq(archive_work.id, rows[index].id));
        }

        return outcomes(results);
      });

    // This script has neither Redis nor the app's page cache.
    expect(await recover()).toEqual([
      ["publicReads", "unresolved", "cacheUnreachable"],
      ["search", "failed", "searchFailed"],
    ]);
    expect(await recover()).toEqual([
      ["publicReads", "unresolved", "cacheUnreachable"],
      ["search", "completed", null],
    ]);
    expect(await recover()).toEqual([
      ["publicReads", "unresolved", "cacheUnreachable"],
    ]);
    expect(bulkIndex).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(indexed(site)).toEqual([["Kept", "public"]]);
  });

  it("may be repeated after its answer was lost", async () => {
    const { site } = open();
    const item = await site.script(
      async world => (await importTopic(world, "Twice")).maintenance,
    );
    const app = site.startApp();
    const send = async () =>
      await site.script(
        async ({ c }) => await dispatchContentHistoricalMaintenance(c, [item]),
      );

    // Both are kept: the first may have read the database too early.
    const [[first], [second]] = [await send(), await send()];
    expect(first.taskId).not.toBe(second.taskId);
    await app.work();
    const [document] = site.memory.rows(core_search_index);
    await send();
    await app.work();

    expect(tasksIn(site).map(({ status }) => status)).toEqual([
      "completed",
      "completed",
      "completed",
    ]);
    expect(site.memory.rows(core_search_index)).toEqual([document]);
  });

  it("is repeated by the worker, and reported once it gives up", async () => {
    const { bulkIndex, refresh, site } = open();
    refresh.mockRejectedValue(new Error("a secret address"));
    const taskId = await site.script(async world => {
      const { maintenance } = await importTopic(world, "Stats");
      const [task] = await dispatchContentHistoricalMaintenance(world.c, [
        maintenance,
      ]);

      return task.taskId;
    });
    const status = async () =>
      await site.script(async ({ c }) => {
        const [task] = await contentHistoricalMaintenanceTasks(c, [taskId]);

        return task;
      });
    const app = site.startApp();

    expect(await status()).toEqual({ error: null, status: "accepted", taskId });
    await app.work();
    // The index is done, but the task isn't.
    expect(indexed(site)).toEqual([["Stats", "public"]]);
    const [{ itemId }] = site.memory.rows(core_search_index);
    const error = `${TOPIC} publicReads pluginFailed: ${String(itemId)}`;
    expect(await status()).toEqual({ error, status: "accepted", taskId });

    for (let attempt = 2; attempt <= 5; attempt++) {
      tick(24 * 60 * MINUTE);
      await app.work();
    }
    expect(await status()).toEqual({ error, status: "failed", taskId });
    expect(bulkIndex).toHaveBeenCalledTimes(5);

    // Finished tasks are cleaned up. A missing one proves nothing.
    tick(365 * 24 * 60 * MINUTE);
    await site.script(async ({ c }) => {
      await deleteExpiredQueueTasks(c as never);
    });
    expect(await status()).toEqual({
      error: null,
      status: "unresolved",
      taskId,
    });
  });

  it("leaves the first edit an ordinary one", async () => {
    const { site } = open();
    const id = await site.script(async world => {
      const { maintenance, row } = await importTopic(world, "Quiet");
      await dispatchContentHistoricalMaintenance(world.c, [maintenance]);

      return row.id;
    });
    await site.startApp().work();
    expect(site.spies.events).toEqual([]);

    await site.script(async world => {
      const outcome = await world.topics.update(
        id,
        { body: mentioning([FAN, WATCHER]), title: "Loud" },
        { actor: by(MODERATOR), expectedVersion: 1 },
      );
      await world.announce(importTopics, outcome);
      await world.drain();

      expect(world.sent()).toEqual([["core.mention", [WATCHER]]]);
    });
    expect(site.spies.events).toContain(`content.${TOPIC}.updated`);
    expect(indexed(site)).toEqual([["Loud", "public"]]);
  });
});

describe("a search rebuild at the same time", () => {
  const rebuildIn = ({ memory }: ImportInstallation) =>
    memory.rows(core_queue).find(({ name }) => name === "rebuild-search-index");

  /**
   * A site whose rebuild has read all topics, and is busy with another
   * collection, when one more topic is imported.
   */
  const importDuringRebuild = async ({ fails = false } = {}) => {
    const seen: { late?: number; waiting?: Record<string, unknown> } = {};
    const importLate = async () =>
      await site.script(
        async world =>
          await world.db.transaction(async tx => {
            const { maintenance } = await importTopic(world, "Late", { tx });
            const [task] = await dispatchContentHistoricalMaintenance(
              world.c,
              [{ ...maintenance, work: ["search"] }],
              { tx },
            );

            return task.taskId;
          }),
      );
    const { site } = open({
      searchIndexers: [
        {
          itemType: "test.others",
          load: async () => {
            if (seen.late === undefined) {
              seen.late = await importLate();
              // Another instance of the app gets to the task first.
              await site.startApp().work();
              seen.waiting = tasksIn(site)[0];
            }
            if (fails) throw new Error("source down");

            return { documents: [], itemsRead: 0 };
          },
        },
      ],
    });
    await site.script(async world => {
      await importTopic(world, "Early");
      await queueSearchRebuild(world.c);
    });

    return { seen, site };
  };

  it("doesn't count as having indexed a later batch", async () => {
    const { seen, site } = await importDuringRebuild();
    const app = site.startApp();

    await app.work();

    // It waited, without using up an attempt or being merged into anything.
    expect(seen.waiting).toMatchObject({
      attempts: 0,
      availableAt: new Date(NOW.getTime() + MINUTE),
      dedupeKey: null,
      id: seen.late,
      lastError: expect.stringContaining(`${TOPIC} search rebuildActive`),
      status: "pending",
    });
    // The rebuild is done, and never saw the later topic.
    expect(rebuildIn(site)).toMatchObject({ status: "completed" });
    expect(titlesIn(site)).toEqual(["Early"]);

    tick(MINUTE);
    await app.work();

    expect(tasksIn(site)).toMatchObject([{ attempts: 1, status: "completed" }]);
    expect(titlesIn(site)).toEqual(["Early", "Late"]);
  });

  it("holds the work up only until it gives up", async () => {
    const { site } = await importDuringRebuild({ fails: true });
    const app = site.startApp();

    for (let round = 0; rebuildIn(site)?.status !== "failed"; round++) {
      expect(round).toBeLessThan(5);
      await app.work();
      expect(tasksIn(site)).toMatchObject([{ attempts: 0, status: "pending" }]);
      tick(60 * MINUTE);
    }
    await app.work();

    expect(tasksIn(site)).toMatchObject([{ attempts: 1, status: "completed" }]);
    expect(titlesIn(site)).toContain("Late");
  });

  it("matters when it starts between the write and the check, for this type only", async () => {
    const { bulkIndex, site } = open();

    await site.script(async world => {
      const { maintenance } = await importTopic(world, "Topic");
      const item = { ...maintenance, work: ["search" as const] };
      const runAgain = async () =>
        outcomes(await runContentHistoricalMaintenance(world.c, [item]));

      await queueSearchRebuild(world.c, { itemType: REPLY });
      expect(await runAgain()).toEqual([["search", "completed", null]]);

      bulkIndex.mockImplementationOnce(async () => {
        await queueSearchRebuild(world.c, { itemType: TOPIC });
      });
      expect(await runAgain()).toEqual([
        ["search", "unresolved", "rebuildActive"],
      ]);
    });
  });
});

describe("what is reported for each record", () => {
  const only = (
    work: "publicReads" | "search",
    ...stored: { maintenance: ContentHistoricalMaintenance }[]
  ) => stored.map(({ maintenance }) => ({ ...maintenance, work: [work] }));

  it("groups searches and checks rebuilds again later", async () => {
    const { bulkIndex, site } = open();

    await site.script(async world => {
      const first = only("search", await importTopic(world, "First"));
      const next = only("search", await importTopic(world, "Next"));
      const run = async (items: ContentHistoricalMaintenance[]) =>
        await runContentHistoricalMaintenance(world.c, items);
      const results = await Promise.all([run(first), run(next), run(first)]);
      for (const result of results) {
        expect(outcomes(result)).toEqual([["search", "completed", null]]);
      }
      expect(bulkIndex).toHaveBeenCalledTimes(1);
      expect(bulkIndex.mock.calls[0][0]).toHaveLength(2);

      await queueSearchRebuild(world.c);
      expect(outcomes(await run(first))).toEqual([
        ["search", "unresolved", "rebuildActive"],
      ]);
      expect(bulkIndex).toHaveBeenCalledTimes(1);
    });
  });

  it("is never completed for a document that is older than the record", async () => {
    const { bulkIndex, site } = open();

    await site.script(async world => {
      const topic = await importTopic(world, "First");
      let version = 1;
      const edit = async () => {
        await world.topics.update(
          topic.row.id,
          { title: `Edit ${version}` },
          { actor: by(MODERATOR), expectedVersion: version },
        );
        version++;
      };

      // Edited while it was being written: the second write has the edit.
      bulkIndex.mockImplementationOnce(edit);
      const items = only("search", topic);
      expect(
        outcomes(await runContentHistoricalMaintenance(world.c, items)),
      ).toEqual([["search", "completed", null]]);
      expect(bulkIndex).toHaveBeenCalledTimes(2);
      expect(indexed(site)).toEqual([["Edit 1", "public"]]);

      bulkIndex.mockImplementation(edit);
      expect(
        outcomes(await runContentHistoricalMaintenance(world.c, items)),
      ).toEqual([["search", "unresolved", "recordChanging"]]);
    });
  });

  it("names the document the engine refused, and the one that got lost", async () => {
    const { bulkIndex, site } = open();

    await site.script(async world => {
      const good = await importTopic(world, "Good");
      const bad = await importTopic(world, "Bad");
      const items = only("search", good, bad);
      bulkIndex.mockImplementation(
        async (_c: unknown, documents: SearchDocument[]) => {
          await Promise.resolve();
          if (documents.some(({ title }) => title === "Bad")) {
            throw new SearchDocumentsRejectedError("mapping");
          }
        },
      );
      expect(
        outcomes(await runContentHistoricalMaintenance(world.c, items)),
      ).toEqual([
        ["search", "completed", null],
        ["search", "failed", "documentRejected"],
      ]);

      bulkIndex.mockImplementation(async () => {
        await world.db
          .delete(core_search_index)
          .where(eq(core_search_index.title, "Good"));
      });
      expect(
        outcomes(await runContentHistoricalMaintenance(world.c, items)),
      ).toEqual([
        ["search", "unresolved", "documentMissing"],
        ["search", "completed", null],
      ]);
    });
  });

  it("includes the ones no installed type can have", async () => {
    const { site } = open();

    await site.script(async world => {
      const [item] = only("search", await importTopic(world, "Known"));

      expect(
        outcomes(
          await runContentHistoricalMaintenance(world.c, [
            { ...item, contentTypeId: "test.removed" },
            { ...item, itemId: "not-a-number" },
            item,
            item,
          ]),
        ),
      ).toEqual([
        ["search", "failed", "targetUnknown"],
        ["search", "failed", "targetUnknown"],
        ["search", "completed", null],
      ]);
    });
  });

  it("doesn't call a page expired that another origin still shows", async () => {
    vi.stubEnv("CRON_SECRET", "0123456789abcdef0123456789abcdef");
    const bodies: Record<string, unknown>[] = [];
    let status = 403;
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);

      return await Promise.resolve(new Response(null, { status }));
    });
    const { site } = open({ contentRevalidateOrigins: ["https://site.test"] });
    const taskId = await site.script(async world => {
      const stored = [
        await importTopic(world, "One"),
        await importTopic(world, "Two"),
      ];
      const [task] = await dispatchContentHistoricalMaintenance(
        world.c,
        only("publicReads", ...stored),
      );

      return task.taskId;
    });
    const app = site.startApp();

    await app.work();
    expect(tasksIn(site)).toMatchObject([
      {
        id: taskId,
        lastError: expect.stringContaining(`${TOPIC} publicReads originFailed`),
        status: "pending",
      },
    ]);

    bodies.length = 0;
    status = 204;
    tick(60 * MINUTE);
    await app.work();
    expect(tasksIn(site)).toMatchObject([{ status: "completed" }]);
    expect(bodies.map(({ slugs }) => slugs)).toEqual([["one"], ["two"]]);
  });
});

describe("the cached pages of a collection", () => {
  const boards = "test.import-boards";
  const left = (
    contentTypeId: string,
    itemId: string,
  ): ContentHistoricalMaintenance => ({
    contentTypeId,
    itemId,
    pluginId: IMPORT_PLUGIN_ID,
    v: 1,
    work: ["access"],
  });
  const both = [left(boards, "7"), left(boards, "8")];

  /** A page cache whose invalidations can be watched and broken. */
  const cachePages = () => {
    const set = vi.fn(
      async (_key: string, _at: number) => await Promise.resolve(),
    );
    configurePageCacheStore({ tags: { set } } as never, { maxLifetime: 60 });

    return {
      expired: () => set.mock.calls.map(([key]) => key),
      set,
    };
  };

  it("are expired once by the app, however many boards were imported", async () => {
    const pages = cachePages();
    const { site } = open();
    await site.script(
      async ({ c }) => await dispatchContentHistoricalMaintenance(c, both),
    );
    expect(pages.set).not.toHaveBeenCalled();

    await site.startApp().work();

    expect(tasksIn(site)).toMatchObject([{ status: "completed" }]);
    expect(pages.expired()).toEqual([
      expect.stringContaining(`${encodeURIComponent(boards)}%3Aaccess`),
      expect.stringContaining(`${encodeURIComponent(boards)}%3Acontainers`),
    ]);
    expect(site.spies.events).toEqual([]);
  });

  it("stay on the list while the cache can't be written", async () => {
    const pages = cachePages();
    pages.set.mockRejectedValue(new Error("cache down"));
    const { site } = open();
    await site.script(
      async ({ c }) => await dispatchContentHistoricalMaintenance(c, both),
    );
    const app = site.startApp();

    await app.work();
    expect(tasksIn(site)).toMatchObject([
      {
        lastError: expect.stringContaining(`${boards} access cacheFailed`),
        status: "pending",
      },
    ]);

    pages.set.mockResolvedValue(undefined);
    tick(60 * MINUTE);
    await app.work();
    expect(tasksIn(site)).toMatchObject([{ status: "completed" }]);
  });

  it("are out of a script's reach, and unknown without the plugin", async () => {
    const { site } = open();

    await site.script(async ({ c }) => {
      expect(
        outcomes(
          await runContentHistoricalMaintenance(c, [
            ...both,
            left("test.removed", "7"),
          ]),
        ),
      ).toEqual([
        ["access", "unresolved", "cacheUnreachable"],
        ["access", "unresolved", "cacheUnreachable"],
        ["access", "failed", "targetUnknown"],
      ]);
    });
  });
});
