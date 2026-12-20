import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { core_content_schedules } from "@/database/content";
import { core_content_submissions } from "@/database/content-submissions";
import { core_content_trash } from "@/database/content-trash";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { defineContentType } from "../../define";
import { ContentTrashedError } from "../../errors";
import { field } from "../../fields";
import { createContentModel } from "../model";
import {
  CONTENT_TRASH_PURGE_BATCH,
  purgeExpiredContentTrash,
} from "./retention";
import {
  ContentTrashRefusal,
  purgeTrashedContentRecord,
  restoreTrashedContentRecord,
  trashContentRecord,
} from "./service";

const PLUGIN = "@vitnode/test";
const DAY = 24 * 60 * 60 * 1000;
const ADMIN = { type: "staff", userId: 1 } as const;

const topics = defineContentType({
  id: "test.trash-topic",
  tableName: "test_trash_topics",
  publication: true,
  visibility: true,
  audit: false,
  editorial: { scheduling: true },
  trash: { retentionDays: 30 },
  fields: {
    title: field.text({ required: true }),
    slug: field.slug({ source: "title" }),
  },
  admin: { titleField: "title" },
});
const topicModel = createContentModel(topics);

const replies = defineContentType({
  id: "test.trash-reply",
  tableName: "test_trash_replies",
  publication: true,
  audit: false,
  trash: true,
  fields: {
    slug: field.slug({ generated: true }),
    body: field.text({ required: true }),
    topic: field.relation({
      target: () => topics,
      required: true,
      onDelete: "cascade",
    }),
    parent: field.relation({
      self: true,
      nullable: true,
      onDelete: "set null",
    }),
  },
  thread: { parent: "parent", root: "topic" },
  publicApi: {
    path: "trash-replies",
    fields: ["id", "slug", "body", "topic", "parent"],
  },
  admin: { titleField: "body" },
});
const replyModel = createContentModel(replies, {
  references: { topic: () => topicModel.columns.id as never },
});

const topicRow = (id: number, overrides: Record<string, unknown> = {}) => ({
  closedAt: null,
  hiddenAt: null,
  hiddenBy: null,
  hiddenReason: null,
  id,
  publishedAt: new Date("2026-01-01T00:00:00.000Z"),
  slug: `topic-${id}`,
  status: "published",
  title: `Topic ${id}`,
  trashedAt: null,
  trashedBy: null,
  trashExpiresAt: null,
  trashOperationId: null,
  version: 1,
  ...overrides,
});

const replyRow = (id: number, topic: number, parent: null | number = null) => ({
  body: `Reply ${id}`,
  slug: `reply-${id}`,
  deletedAt: null,
  deletedBy: null,
  id,
  parent,
  publishedAt: new Date("2026-01-01T00:00:00.000Z"),
  status: "published",
  topic,
  trashedAt: null,
  trashedBy: null,
  trashExpiresAt: null,
  trashOperationId: null,
});

const setup = (
  seed: {
    replies?: Record<string, unknown>[];
    schedules?: Record<string, unknown>[];
    submissions?: Record<string, unknown>[];
    topics?: Record<string, unknown>[];
  } = {},
) => {
  const memory = createMemoryDb([
    [topicModel.table, seed.topics ?? [topicRow(1)]],
    [replyModel.table, seed.replies ?? []],
    [core_content_trash, []],
    [core_content_schedules, seed.schedules ?? []],
    [core_content_submissions, seed.submissions ?? []],
    [core_users, []],
  ]);
  const values: Record<string, unknown> = {
    cache: createTestCache(),
    core: {
      contentModels: [
        { model: topicModel, pluginId: PLUGIN },
        { model: replyModel, pluginId: PLUGIN },
      ],
    },
    db: memory.db,
    events: {
      emit: async () =>
        await Promise.resolve({
          delivered: 0,
          eventId: "event",
          failures: [],
          status: "delivered",
        }),
    },
    log: { debug: () => undefined, error: () => undefined },
  };
  const c = { get: (key: string) => values[key] } as unknown as Context;

  return { c, memory, rows: memory.rows };
};

const target = { model: topicModel as never, pluginId: PLUGIN };
const replyTarget = { model: replyModel as never, pluginId: PLUGIN };

describe("moving a record to the Recycle Bin", () => {
  it("keeps the prior state and writes one bin entry with the retention", async () => {
    const { c, rows } = setup({
      topics: [topicRow(1, { hiddenAt: new Date() })],
    });

    const outcome = await trashContentRecord(c, target, 1, { actor: ADMIN });

    expect(outcome?.changed).toBe(true);
    const [stored] = rows(topicModel.table);
    // The version moves, so an editor holding the old one gets a conflict.
    expect(stored).toMatchObject({
      status: "published",
      trashedBy: 1,
      version: 2,
    });
    expect(stored?.hiddenAt).toBeInstanceOf(Date);
    const [entry] = rows(core_content_trash);
    expect(entry).toMatchObject({
      contentTypeId: "test.trash-topic",
      itemId: "1",
      priorState: { closed: false, hidden: true, status: "published" },
      title: "Topic 1",
    });
    const expiresAt = entry?.expiresAt as Date;
    const trashedAt = entry?.trashedAt as Date;
    expect(expiresAt.getTime() - trashedAt.getTime()).toBe(30 * DAY);
    expect(stored?.trashOperationId).toBe(entry?.operationId);
  });

  it("is idempotent: a retry neither duplicates the entry nor extends retention", async () => {
    const { c, rows } = setup();

    const first = await trashContentRecord(c, target, 1, { actor: ADMIN });
    const second = await trashContentRecord(c, target, 1, { actor: ADMIN });

    expect(second?.changed).toBe(false);
    expect(second?.entry.expiresAt).toEqual(first?.entry.expiresAt);
    expect(second?.entry.operationId).toBe(first?.entry.operationId);
    expect(rows(core_content_trash)).toHaveLength(1);
  });

  it("cancels pending schedules and the record's own pending submissions", async () => {
    const { c, rows } = setup({
      schedules: [
        {
          action: "publish",
          contentTypeId: "test.trash-topic",
          id: 1,
          itemId: "1",
          pluginId: PLUGIN,
          scheduledFor: new Date(Date.now() + DAY),
          status: "pending",
        },
      ],
      submissions: [
        {
          contentTypeId: "test.trash-topic",
          id: 1,
          itemId: "1",
          kind: "update",
          pluginId: PLUGIN,
          status: "pending",
        },
      ],
    });

    await trashContentRecord(c, target, 1, { actor: ADMIN });

    expect(rows(core_content_schedules)[0]?.status).toBe("cancelled");
    expect(rows(core_content_submissions)[0]?.status).toBe("cancelled");
  });

  it("returns null for a record that does not exist", async () => {
    const { c, rows } = setup();

    expect(await trashContentRecord(c, target, 9, { actor: ADMIN })).toBeNull();
    expect(rows(core_content_trash)).toHaveLength(0);
  });
});

describe("restoring from the Recycle Bin", () => {
  it("clears the tombstone and the entry and keeps every other column", async () => {
    const { c, rows } = setup({
      topics: [topicRow(1, { hiddenAt: new Date("2026-02-01") })],
    });
    await trashContentRecord(c, target, 1, { actor: ADMIN });

    const outcome = await restoreTrashedContentRecord(c, target, 1, {
      actor: ADMIN,
    });

    expect(outcome.isPublic).toBe(false);
    expect(rows(topicModel.table)[0]).toMatchObject({
      hiddenAt: new Date("2026-02-01"),
      publishedAt: new Date("2026-01-01T00:00:00.000Z"),
      status: "published",
      trashedAt: null,
      trashOperationId: null,
    });
    expect(rows(core_content_trash)).toHaveLength(0);
  });

  it.each([
    ["a record that is not trashed", "CONTENT_NOT_TRASHED", false],
    ["a stale operation id", "CONTENT_TRASH_STALE", true],
  ])("refuses %s", async (_label, code, trash) => {
    const { c } = setup();
    if (trash) await trashContentRecord(c, target, 1, { actor: ADMIN });

    await expect(
      restoreTrashedContentRecord(c, target, 1, {
        actor: ADMIN,
        operationId: "00000000-0000-4000-8000-000000000000",
      }),
    ).rejects.toMatchObject({ code });
  });

  it("refuses a reply while its thread root is still in the bin", async () => {
    const { c } = setup({ replies: [replyRow(10, 1)] });
    await trashContentRecord(c, replyTarget, 10, { actor: ADMIN });
    await trashContentRecord(c, target, 1, { actor: ADMIN });

    await expect(
      restoreTrashedContentRecord(c, replyTarget, 10, { actor: ADMIN }),
    ).rejects.toMatchObject({ code: "CONTENT_TRASH_PARENT_TRASHED" });

    await restoreTrashedContentRecord(c, target, 1, { actor: ADMIN });
    await expect(
      restoreTrashedContentRecord(c, replyTarget, 10, { actor: ADMIN }),
    ).resolves.toMatchObject({ isPublic: true });
  });
});

describe("writes to a trashed record", () => {
  it("refuses an edit until the record is restored", async () => {
    const { c } = setup();
    await trashContentRecord(c, target, 1, { actor: ADMIN });

    await expect(
      topicModel.service(c).update(1, { title: "Changed" }),
    ).rejects.toBeInstanceOf(ContentTrashedError);
  });
});

describe("purging from the Recycle Bin", () => {
  const trashedEntry = async (c: Context) => {
    const outcome = await trashContentRecord(c, target, 1, { actor: ADMIN });

    return outcome?.entry.operationId ?? "";
  };

  it("refuses a stale job after a restore and re-trash, and touches nothing", async () => {
    const { c, rows } = setup();
    const stale = await trashedEntry(c);
    await restoreTrashedContentRecord(c, target, 1, { actor: ADMIN });
    await trashedEntry(c);

    await expect(
      purgeTrashedContentRecord(c, target, 1, { operationId: stale }),
    ).rejects.toMatchObject({ code: "CONTENT_TRASH_STALE" });
    expect(rows(topicModel.table)).toHaveLength(1);
    expect(rows(core_content_trash)).toHaveLength(1);
  });

  it("refuses an unexpired entry for the retention worker", async () => {
    const { c, rows } = setup();
    const operationId = await trashedEntry(c);

    await expect(
      purgeTrashedContentRecord(c, target, 1, {
        operationId,
        requireExpired: true,
      }),
    ).rejects.toBeInstanceOf(ContentTrashRefusal);
    expect(rows(topicModel.table)).toHaveLength(1);
  });

  it("refuses when the confirmed descendant count moved", async () => {
    const { c, rows } = setup({
      replies: [replyRow(10, 1), replyRow(11, 1)],
    });
    const operationId = await trashedEntry(c);

    await expect(
      purgeTrashedContentRecord(c, target, 1, {
        expectedDescendants: 1,
        operationId,
      }),
    ).rejects.toMatchObject({
      code: "CONTENT_TRASH_IMPACT_CHANGED",
      details: { descendantCount: 2 },
    });
    expect(rows(core_content_trash)[0]?.purgeStartedAt ?? null).toBeNull();
  });

  it("waits for a child trashed on its own with a later deadline", async () => {
    const { c, memory } = setup({ replies: [replyRow(10, 1)] });
    const operationId = await trashedEntry(c);
    await trashContentRecord(c, replyTarget, 10, { actor: ADMIN });
    await memory.db
      .update(core_content_trash)
      .set({ expiresAt: new Date(Date.now() - DAY) })
      .where(eq(core_content_trash.itemId, "1"));

    await expect(
      purgeTrashedContentRecord(c, target, 1, {
        operationId,
        requireExpired: true,
      }),
    ).rejects.toMatchObject({
      code: "CONTENT_TRASH_NOT_EXPIRED",
      details: { waitsFor: "test.trash-reply" },
    });
  });
});

describe("a purge under way", () => {
  it("keeps a reply out of the bin while its topic's purge is deleting it", async () => {
    const { c, memory, rows } = setup({ replies: [replyRow(10, 1)] });
    await trashContentRecord(c, target, 1, { actor: ADMIN });
    await memory.db
      .update(core_content_trash)
      .set({ purgeStartedAt: new Date() })
      .where(eq(core_content_trash.itemId, "1"));

    expect(
      await trashContentRecord(c, replyTarget, 10, { actor: ADMIN }),
    ).toBeNull();
    expect(rows(replyModel.table)[0]?.trashedAt).toBeNull();
    expect(rows(core_content_trash)).toHaveLength(1);
  });

  it("drops the entry of a record that is already gone", async () => {
    const { c, memory, rows } = setup();
    const outcome = await trashContentRecord(c, target, 1, { actor: ADMIN });
    await memory.db.delete(topicModel.table);

    await expect(
      purgeTrashedContentRecord(c, target, 1, {
        operationId: outcome?.entry.operationId ?? "",
      }),
    ).rejects.toMatchObject({ code: "CONTENT_TRASH_NOT_FOUND" });
    expect(rows(core_content_trash)).toHaveLength(0);
  });
});

describe("the retention worker", () => {
  it("reaches due entries behind a full batch of uninstalled ones", async () => {
    const { c, memory, rows } = setup();
    await trashContentRecord(c, target, 1, { actor: ADMIN });
    await memory.db
      .update(core_content_trash)
      .set({ expiresAt: new Date(Date.now() - DAY) })
      .where(eq(core_content_trash.itemId, "1"));
    const [installed] = rows(core_content_trash);
    await memory.db.insert(core_content_trash).values(
      Array.from({ length: CONTENT_TRASH_PURGE_BATCH }, (_, index) => ({
        ...installed,
        contentTypeId: "gallery.photo",
        expiresAt: new Date(Date.now() - 2 * DAY),
        id: 1000 + index,
        itemId: String(1000 + index),
        operationId: crypto.randomUUID(),
        pluginId: "@vitnode/gallery",
      })) as never,
    );

    const result = await purgeExpiredContentTrash(c);

    expect(result).toMatchObject({
      purged: 1,
      uninstalled: CONTENT_TRASH_PURGE_BATCH,
    });
    expect(rows(topicModel.table)).toHaveLength(0);
  });
});

describe("a completed purge", () => {
  it("deletes the record with its children and drops their bin entries", async () => {
    const { c, rows } = setup({
      replies: [replyRow(10, 1), replyRow(11, 1)],
    });
    await trashContentRecord(c, replyTarget, 11, { actor: ADMIN });
    const outcome = await trashContentRecord(c, target, 1, { actor: ADMIN });

    const result = await purgeTrashedContentRecord(c, target, 1, {
      expectedDescendants: 2,
      operationId: outcome?.entry.operationId ?? "",
    });

    expect(result.descendantCount).toBe(2);
    expect(rows(topicModel.table)).toHaveLength(0);
    expect(rows(core_content_trash)).toHaveLength(0);
  });
});
