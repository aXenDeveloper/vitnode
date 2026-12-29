import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImportWorld } from "@/tests/historical-import";

import { core_audit_logs } from "@/database/audit";
import { core_content_revisions } from "@/database/content";
import { core_content_activity } from "@/database/content-activity";
import { core_content_submissions } from "@/database/content-submissions";
import { core_files } from "@/database/files";
import { core_mentions } from "@/database/mentions";
import { core_queue } from "@/database/queue";
import {
  IMPORT_BOARD,
  IMPORT_FILE,
  IMPORT_PLUGIN_ID,
  importReplies,
  importTopics,
  MEMBER,
  mentioning,
  withImportWorld,
} from "@/tests/historical-import";

import type { ContentHistoricalState } from "./historical-state";
import type { ContentDatabase } from "./service";

import { submitContentHistoricalDraft } from "../approvals/server/historical";
import { CONTENT_HISTORICAL_UPDATE_CODES as CODES } from "../const";
import { CONTENT_SYSTEM_ACTOR } from "./actor";
import {
  bindContentAttachment,
  setContentHistoricalAttribution,
} from "./provenance";
import { loadContentEditCounts } from "./public-history-routes";

const { AUTHOR, FAN, MODERATOR, NEWCOMER, WATCHER } = MEMBER;
const TOPIC = importTopics.definition.id;
const IMPORTED = new Date("2026-12-01T12:00:00.000Z");
const CORRECTED = new Date("2026-12-05T08:00:00.000Z");
const CREATED = new Date("2014-06-01T12:30:00.123Z");
const EDITED = new Date("2014-07-01T00:00:00.456Z");
const PUBLIC = { createdAt: CREATED, publishedAt: CREATED, updatedAt: EDITED };
const actor = CONTENT_SYSTEM_ACTOR;
const by = (userId: number) => ({ type: "api", userId }) as const;

beforeEach(() => {
  vi.useFakeTimers({ now: IMPORTED, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const importTopic = async (
  { db, topics }: ImportWorld,
  {
    author = AUTHOR,
    body = mentioning([FAN]),
    state = PUBLIC,
    title = "Old topic",
  }: {
    author?: null | number;
    body?: ReturnType<typeof mentioning>;
    state?: ContentHistoricalState;
    title?: string;
  } = {},
) => {
  const { revisionId, row } = await db.transaction(
    async tx =>
      await topics.createHistorical(
        { author, board: IMPORT_BOARD, body, title },
        { actor, state, tx },
      ),
  );
  if (revisionId === null) throw new Error("Topics are editorial.");

  return { id: row.id, revisionId };
};

const correct = async (
  { db, topics }: ImportWorld,
  { id, revisionId }: { id: number; revisionId: number },
  values: object,
) =>
  await db.transaction(
    async tx =>
      await topics.updateHistorical(id, values, {
        actor,
        expectedRevisionId: revisionId,
        tx,
      }),
  );

const topicRow = ({ rows }: ImportWorld, id: number) => {
  const row = rows(importTopics.table).find(entry => entry.id === id);
  if (!row) throw new Error(`No topic ${id}.`);

  return row;
};

const newestRevision = ({ rows }: ImportWorld) => {
  const revision = rows(core_content_revisions).at(-1);
  if (!revision) throw new Error("No revision.");

  return revision;
};

const mentioned = ({ rows }: ImportWorld) =>
  rows(core_mentions)
    .map(({ userId }) => userId as number)
    .sort((a, b) => a - b);

describe("correcting an imported record", () => {
  it("changes the words, keeps every date, and tells nobody", async () => {
    await withImportWorld(async (world, spies) => {
      const topic = await importTopic(world, {
        state: { ...PUBLIC, closed: { at: EDITED, by: MODERATOR } },
      });
      const before = topicRow(world, topic.id);
      const activity = world.rows(core_content_activity);
      vi.setSystemTime(CORRECTED);
      const body = mentioning([WATCHER], { text: "New link" });

      const result = await correct(world, topic, { body, title: "Fixed" });

      const revision = newestRevision(world);
      expect(result).toEqual({
        maintenance: {
          contentTypeId: TOPIC,
          itemId: String(topic.id),
          pluginId: IMPORT_PLUGIN_ID,
          v: 1,
          work: ["publicReads", "search"],
        },
        revisionId: revision.id,
        status: "applied",
        version: 2,
      });
      expect(topicRow(world, topic.id)).toEqual({
        ...before,
        body,
        title: "Fixed",
        version: 2,
      });
      expect(revision).toMatchObject({
        createdAt: CORRECTED,
        operation: "update",
        snapshot: { historical: true },
      });
      expect(world.rows(core_audit_logs).at(-1)).toMatchObject({
        action: "content.updated",
        actorType: "system",
        createdAt: CORRECTED,
        metadata: { historical: true },
      });
      // The entry of the old close, and none that says it was renamed today.
      expect(world.rows(core_content_activity)).toEqual(activity);
      expect(spies.events).toEqual([]);
      expect(world.rows(core_queue)).toEqual([]);
      expect(world.sent()).toEqual([]);
    });
  });

  it("writes nothing when the record says so already, whoever wrote it last", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      const body = mentioning([], { text: "Fixed" });
      const applied = await correct(world, topic, { body, title: "Fixed" });
      if (applied.status !== "applied") throw new Error(applied.status);
      const revisions = world.rows(core_content_revisions);
      const unchanged = {
        current: { revisionId: applied.revisionId, version: 2 },
        status: "unchanged",
      };

      for (const revisionId of [topic.revisionId, applied.revisionId]) {
        await expect(
          correct(world, { ...topic, revisionId }, { body, title: "Fixed" }),
        ).resolves.toEqual(unchanged);
      }
      // PostgreSQL gives a document back with its keys in another order.
      const { content, type } = body;
      await expect(
        correct(world, topic, { body: { type, content } }),
      ).resolves.toEqual(unchanged);
      expect(world.rows(core_content_revisions)).toEqual(revisions);
    });
  });

  it("is told of a correction it didn't know, and can go on", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      const other = await importTopic(world, { title: "Another topic" });
      const applied = await correct(world, topic, { title: "Fixed" });
      if (applied.status !== "applied") throw new Error(applied.status);

      const results = await world.db.transaction(async tx => {
        const options = { actor, tx };

        return [
          await world.topics.updateHistorical(
            topic.id,
            { title: "From an older plan" },
            { ...options, expectedRevisionId: topic.revisionId },
          ),
          await world.topics.updateHistorical(
            other.id,
            { title: "Next one" },
            { ...options, expectedRevisionId: other.revisionId },
          ),
        ];
      });

      expect(results).toMatchObject([
        {
          current: { revisionId: applied.revisionId, version: 2 },
          reason: "revision_changed",
          status: "conflict",
        },
        { status: "applied" },
      ]);
      expect(topicRow(world, topic.id).title).toBe("Fixed");
    });
  });

  it("doesn't count as an edit that readers are told about", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      const edits = async () =>
        (
          await loadContentEditCounts(world.c, importTopics.definition, [
            topic.id,
          ])
        ).get(String(topic.id)) ?? 0;
      await correct(world, topic, { title: "Fixed" });
      expect(await edits()).toBe(0);

      await world.topics.update(
        topic.id,
        { title: "Edited" },
        { actor: by(AUTHOR), expectedVersion: 2 },
      );

      expect(await edits()).toBe(1);
    });
  });

  it("leaves the next ordinary edit an ordinary one", async () => {
    await withImportWorld(async (world, spies) => {
      const topic = await importTopic(world);
      await correct(world, topic, { body: mentioning([NEWCOMER, WATCHER]) });
      expect(mentioned(world)).toEqual([WATCHER, NEWCOMER]);
      vi.setSystemTime(CORRECTED);

      const outcome = await world.topics.update(
        topic.id,
        { body: mentioning([NEWCOMER, WATCHER, MODERATOR]) },
        { actor: by(AUTHOR), expectedVersion: 2 },
      );
      await world.announce(importTopics, outcome);
      await world.drain();

      // Neither the member the correction dropped nor those it added.
      expect(world.sent()).toEqual([["core.mention", [MODERATOR]]]);
      expect(spies.events).toContain(`content.${TOPIC}.updated`);
      expect(spies.events.filter(name => name.includes("mention"))).toEqual([
        "mention.created",
      ]);
      expect(topicRow(world, topic.id).updatedAt).toEqual(CORRECTED);
      expect(newestRevision(world).snapshot).not.toHaveProperty("historical");
    });
  });
});

describe("a record that somebody touched since", () => {
  const DRAFT = { createdAt: CREATED };

  it.each<
    [
      string,
      (world: ImportWorld, id: number) => Promise<unknown>,
      ContentHistoricalState?,
    ]
  >([
    [
      "edited",
      async ({ topics }, id) =>
        await topics.update(
          id,
          { title: "By hand" },
          { actor: by(AUTHOR), expectedVersion: 1 },
        ),
    ],
    [
      "hidden",
      async ({ topics }, id) => await topics.hide(id, { actor: by(MODERATOR) }),
    ],
    [
      "shown again",
      async ({ topics }, id) =>
        await topics.unhide(id, { actor: by(MODERATOR) }),
      { ...PUBLIC, hidden: { at: EDITED, by: null } },
    ],
    [
      "published",
      async ({ topics }, id) =>
        await topics.publish(id, { actor: by(MODERATOR) }),
      DRAFT,
    ],
    [
      "unpublished",
      async ({ topics }, id) =>
        await topics.unpublish(id, { actor: by(MODERATOR) }),
    ],
  ])("is closed to the import once %s", async (_label, touch, state) => {
    await withImportWorld(async world => {
      const topic = await importTopic(world, { state });
      await touch(world, topic.id);
      const stored = topicRow(world, topic.id);

      await expect(
        correct(world, topic, { title: "By the import" }),
      ).resolves.toMatchObject({ reason: "revision_changed" });
      // Naming the newest revision proves nothing: a person wrote it.
      await expect(
        correct(
          world,
          { ...topic, revisionId: newestRevision(world).id as number },
          { title: "By the import" },
        ),
      ).resolves.toMatchObject({ reason: "not_imported" });
      expect(topicRow(world, topic.id)).toEqual(stored);
    });
  });

  it("stays closed when an older version was restored", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      await world.topics.update(
        topic.id,
        { title: "By hand" },
        { actor: by(AUTHOR), expectedVersion: 1 },
      );
      await world.topics.restore(topic.id, topic.revisionId, {
        actor: by(AUTHOR),
        expectedVersion: 2,
      });

      await expect(
        correct(
          world,
          { ...topic, revisionId: newestRevision(world).id as number },
          { title: "By the import" },
        ),
      ).resolves.toMatchObject({ reason: "not_imported" });
    });
  });

  it("was never the import's when a member wrote it", async () => {
    await withImportWorld(async world => {
      const { revisionId, row } = await world.topics.create(
        {
          author: AUTHOR,
          board: IMPORT_BOARD,
          body: mentioning([]),
          title: "Live",
        },
        { actor: by(AUTHOR) },
      );
      if (revisionId === null) throw new Error("Topics are editorial.");

      await expect(
        correct(world, { id: row.id, revisionId }, { title: "Silent" }),
      ).resolves.toMatchObject({ reason: "not_imported" });
    });
  });

  // None of these is an edit, so none may shut the import out.
  it("stays open to it after a close, a name and a confirmed file", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world, {
        author: null,
        body: mentioning([], {
          nodes: [{ attrs: { fileId: IMPORT_FILE }, type: "attachment" }],
        }),
      });
      const target = { contentTypeId: TOPIC, itemId: topic.id };
      await world.db.transaction(async tx => {
        await setContentHistoricalAttribution(
          world.c,
          tx,
          { ...target, field: "author" },
          { name: "Kasia", type: "guest" },
        );
        await bindContentAttachment(
          world.c,
          tx,
          { ...target, field: "body" },
          IMPORT_FILE,
        );
      });
      const closed = { closedAt: IMPORTED, closedBy: MODERATOR };
      await world.db.update(importTopics.table).set(closed as never);

      await expect(
        correct(world, topic, { title: "Fixed" }),
      ).resolves.toMatchObject({ status: "applied" });
      expect(topicRow(world, topic.id)).toMatchObject(closed);
      expect(
        world.rows(importTopics.provenanceTables.attributions as never),
      ).toMatchObject([{ name: "Kasia" }]);
    });
  });

  it("is reported when it is gone, or only a placeholder of it is left", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      const { revisionId, row } = await world.replies.createHistorical(
        { body: mentioning([]), topic: topic.id },
        { actor, state: PUBLIC },
      );
      await world.db
        .update(importReplies.table)
        .set({ deletedAt: CORRECTED } as never);
      const gone = { current: null, reason: "record_gone", status: "conflict" };

      await expect(
        world.db.transaction(
          async tx =>
            await world.replies.updateHistorical(
              row.id,
              { body: mentioning([FAN]) },
              { actor, expectedRevisionId: revisionId ?? 0, tx },
            ),
        ),
      ).resolves.toEqual(gone);
      await expect(
        correct(world, { id: 999, revisionId: 1 }, { title: "Nobody" }),
      ).resolves.toEqual(gone);
    });
  });
});

describe("what a correction can't do", () => {
  it.each([
    "author",
    "board",
    "slug",
    "tags",
    "createdAt",
    "publishedAt",
    "updatedAt",
    "hiddenAt",
    "closedAt",
    "version",
    "constructor",
    "nothing",
  ])("sets %s", async key => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);

      await expect(
        correct(world, topic, { [key]: null, title: "Fixed" }),
      ).rejects.toMatchObject({ code: CODES.fieldProtected, field: key });
      expect(topicRow(world, topic.id).version).toBe(1);
    });
  });

  it("starts from a request, or without a transaction", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      const values = { title: "Silent" };
      const options = { actor, expectedRevisionId: topic.revisionId };
      const request = new Proxy(world.c, {
        get: (target, key) =>
          typeof key === "symbol" ? undefined : Reflect.get(target, key),
      });
      const fromRequest = importTopics.editorialService?.(request, {
        pluginId: IMPORT_PLUGIN_ID,
      });

      await world.db.transaction(async tx => {
        await expect(
          fromRequest?.updateHistorical(topic.id, values, { ...options, tx }),
        ).rejects.toMatchObject({ code: CODES.requestContext });
      });
      await expect(
        world.topics.updateHistorical(topic.id, values, {
          ...options,
          tx: world.db,
        }),
      ).rejects.toMatchObject({ code: CODES.transactionRequired });
      expect(topicRow(world, topic.id).title).toBe("Old topic");
    });
  });

  it.each([
    ["an unknown file", 999, CODES.fileMissing],
    ["an id no file can have", 99_999_999_999, CODES.fileMissing],
  ])("names %s", async (_label, fileId, code) => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);

      await world.db.transaction(async tx => {
        const run = async (values: object) =>
          await world.topics.updateHistorical(topic.id, values, {
            actor,
            expectedRevisionId: topic.revisionId,
            tx,
          });
        const nodes = [{ attrs: { fileId }, type: "attachment" as const }];
        await expect(
          run({ body: mentioning([], { nodes }) }),
        ).rejects.toMatchObject({ code, field: "body" });
        for (const values of [{}, { title: 5 }]) {
          await expect(run(values)).rejects.toMatchObject({ name: "ZodError" });
        }
        await expect(run({ title: "Fixed" })).resolves.toMatchObject({
          status: "applied",
        });
      });
    });
  });
});

describe("a corrected record that readers don't see", () => {
  it("shows moderators the draft as it is now", async () => {
    await withImportWorld(async world => {
      const draft = await importTopic(world, { state: { createdAt: CREATED } });
      await world.db.transaction(
        async tx =>
          await submitContentHistoricalDraft(
            world.c,
            tx,
            { contentTypeId: TOPIC, itemId: draft.id },
            { submittedAt: CREATED },
          ),
      );
      // What a plugin showed the moderator beside the fields.
      await world.db.update(core_content_submissions).set({
        values: {
          ...(world.rows(core_content_submissions)[0].values as object),
          poll: "Which day?",
        },
      });

      const result = await correct(world, draft, {
        body: mentioning([NEWCOMER]),
        title: "Fixed",
      });

      expect(result).toMatchObject({
        maintenance: { work: ["search"] },
        status: "applied",
      });
      expect(world.rows(core_content_submissions)).toMatchObject([
        { status: "pending", values: { poll: "Which day?", title: "Fixed" } },
      ]);
      expect(mentioned(world)).toEqual([]);
    });
  });

  it("stays hidden, for the same reason", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world, {
        state: {
          ...PUBLIC,
          hidden: { at: EDITED, by: MODERATOR, reason: "Spam" },
        },
      });
      const before = topicRow(world, topic.id);

      await expect(
        correct(world, topic, { title: "Fixed" }),
      ).resolves.toMatchObject({ maintenance: { work: ["search"] } });
      expect(topicRow(world, topic.id)).toEqual({
        ...before,
        title: "Fixed",
        version: 2,
      });
    });
  });

  it("waits for the decision about a member's own edit", async () => {
    await withImportWorld(async world => {
      const topic = await importTopic(world);
      await world.db.insert(core_content_submissions).values({
        baseVersion: 1,
        contentTypeId: TOPIC,
        itemId: String(topic.id),
        kind: "edit",
        pluginId: IMPORT_PLUGIN_ID,
        status: "pending",
        values: {},
      });

      await expect(
        correct(world, topic, { title: "Fixed" }),
      ).resolves.toMatchObject({ reason: "edit_pending", status: "conflict" });
      expect(topicRow(world, topic.id).version).toBe(1);
    });
  });
});

describe("the files of a corrected text", () => {
  const OWN = 51;
  const withFiles = (fileIds: number[], text: string) =>
    mentioning([], {
      nodes: fileIds.map(fileId => ({
        attrs: { fileId },
        type: "attachment" as const,
      })),
      text,
    });

  it("are confirmed with it or not at all, and lose it with the reference", async () => {
    await withImportWorld(async world => {
      await world.db.insert(core_files).values({
        folder: "editor",
        id: OWN,
        key: "51.pdf",
        name: "own.pdf",
        size: 3,
        userId: AUTHOR,
        visibility: "private",
      });
      const topic = await importTopic(world);
      const { fileBindings } = importTopics.provenanceTables;
      if (!fileBindings) throw new Error("Topics keep confirmations.");
      const bindings = () => world.rows(fileBindings);
      let { revisionId } = topic;
      const step = async (
        fileIds: number[],
        text: string,
        after: (tx: ContentDatabase) => Promise<unknown> = async () =>
          await Promise.resolve(),
      ) => {
        await world.db.transaction(async tx => {
          const result = await world.topics.updateHistorical(
            topic.id,
            { body: withFiles(fileIds, text) },
            { actor, expectedRevisionId: revisionId, tx },
          );
          if (result.status !== "applied") throw new Error(result.status);
          await after(tx);
          ({ revisionId } = result);
        });
      };
      const confirm = async (tx: ContentDatabase) => {
        const { status } = await bindContentAttachment(
          world.c,
          tx,
          { contentTypeId: TOPIC, field: "body", itemId: topic.id },
          IMPORT_FILE,
        );
        if (status === "conflict") throw new Error("withdrawn before");
      };

      const before = [topicRow(world, topic.id), mentioned(world)];
      await expect(
        step([IMPORT_FILE, OWN], "Both", async tx => {
          await confirm(tx);
          throw new Error("the map failed");
        }),
      ).rejects.toThrow("the map failed");
      expect([topicRow(world, topic.id), mentioned(world)]).toEqual(before);
      expect(bindings()).toEqual([]);
      expect(world.rows(core_content_revisions)).toHaveLength(1);

      await step([IMPORT_FILE, OWN], "Both", confirm);
      await step([IMPORT_FILE, OWN], "Both, in other words");
      expect(bindings()).toMatchObject([
        { fileId: IMPORT_FILE, revokedAt: null },
      ]);

      await step([OWN], "Only the author's");
      expect(bindings()).toMatchObject([
        { fileId: IMPORT_FILE, revokedAt: IMPORTED },
      ]);
      await expect(step([IMPORT_FILE, OWN], "Back", confirm)).rejects.toThrow(
        "withdrawn before",
      );
      expect(topicRow(world, topic.id).body).toEqual(
        withFiles([OWN], "Only the author's"),
      );
    });
  });
});
