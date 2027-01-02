import { OpenAPIHono } from "@hono/zod-openapi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImportWorld } from "@/tests/historical-import";

import { core_audit_logs } from "@/database/audit";
import {
  core_content_revisions,
  core_content_slug_history,
} from "@/database/content";
import { adminUser } from "@/tests/admin-user";
import { createTestCache } from "@/tests/cache";
import { archiveGuides, createArchive } from "@/tests/content-provenance";
import {
  IMPORT_BOARD,
  IMPORT_PLUGIN_ID,
  importLabels,
  importNotes,
  importReplies,
  importTopics,
  MEMBER,
  mentioning,
  withImportWorld,
} from "@/tests/historical-import";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import type { ContentHistoricalState } from "./historical-state";

import { CONTENT_HISTORICAL_STATE_CODES as CODES } from "../const";
import { ContentHistoricalStateError } from "../errors";
import { CONTENT_SYSTEM_ACTOR } from "./actor";
import { setContentHistoricalAttribution } from "./provenance";
import { buildContentPublicRoutes } from "./public-routes";
import { buildContentRoutes } from "./routes";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const LATER = new Date("2026-12-02T08:30:00.000Z");
const at = (value: string) => new Date(value);

const CREATED = at("2014-06-01T12:30:00.123Z");
const PUBLISHED = at("2014-06-01T12:31:00.000Z");
const EDITED = at("2014-07-02T09:00:00.000Z");
const HIDDEN = at("2016-01-01T00:00:00.000Z");
const CLOSED = at("2015-03-02T08:00:00.000Z");
const FUTURE = at("2027-01-01T00:00:00.000Z");
const BEFORE = at("2014-01-01T00:00:00.000Z");
const PUBLIC = { createdAt: CREATED, publishedAt: PUBLISHED };

const actor = CONTENT_SYSTEM_ACTOR;
const byModerator = { type: "staff", userId: MEMBER.MODERATOR } as const;
const topicValues = {
  author: MEMBER.AUTHOR,
  board: IMPORT_BOARD,
  body: mentioning([]),
  title: "Old topic",
};

// The in-memory database reads the same clock for `defaultNow()`, so a date
// that came from a column default instead of the caller would read as `NOW`.
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const rowOf = (
  { rows }: ImportWorld,
  table: Parameters<ImportWorld["rows"]>[0],
  id: number | string,
) => {
  const row = rows(table).find(entry => entry.id === id);
  if (!row) throw new Error(`No row ${id}.`);

  return row;
};

describe("a discussion written long ago", () => {
  /** A published and edited topic with a hidden reply, and a closed topic. */
  const importDiscussion = async ({ db, replies, topics }: ImportWorld) =>
    await db.transaction(async tx => {
      const topic = await topics.createHistorical(topicValues, {
        actor,
        state: { ...PUBLIC, updatedAt: EDITED },
        tx,
      });
      const reply = await replies.createHistorical(
        { body: mentioning([]), topic: topic.row.id },
        {
          actor: byModerator,
          state: {
            ...PUBLIC,
            hidden: { at: HIDDEN, by: MEMBER.MODERATOR, reason: " Spam " },
          },
          tx,
        },
      );
      const closed = await topics.createHistorical(
        { ...topicValues, title: "Closed topic" },
        { actor, state: { ...PUBLIC, closed: { at: CLOSED, by: null } }, tx },
      );

      return {
        closed: closed.row.id,
        reply: reply.row.id,
        topic: topic.row.id,
      };
    });

  it("keeps every date and who moderated it", async () => {
    await withImportWorld(async world => {
      const ids = await importDiscussion(world);

      expect(rowOf(world, importTopics.table, ids.topic)).toMatchObject({
        ...PUBLIC,
        author: MEMBER.AUTHOR,
        closedAt: null,
        closedBy: null,
        hiddenAt: null,
        hiddenBy: null,
        slug: "old-topic",
        status: "published",
        updatedAt: EDITED,
        version: 1,
      });
      expect(rowOf(world, importReplies.table, ids.reply)).toMatchObject({
        ...PUBLIC,
        author: null,
        hiddenAt: HIDDEN,
        hiddenBy: MEMBER.MODERATOR,
        hiddenReason: "Spam",
        status: "published",
        // Hiding a post isn't an edit of it.
        updatedAt: PUBLISHED,
      });
      expect(rowOf(world, importTopics.table, ids.closed)).toMatchObject({
        ...PUBLIC,
        closedAt: CLOSED,
        closedBy: null,
        updatedAt: PUBLISHED,
      });
    });
  });

  it("dates its revisions and audit entries now, by whoever ran the import", async () => {
    await withImportWorld(async world => {
      await importDiscussion(world);

      const audits = world.rows(core_audit_logs);
      expect(
        audits.map(row => [row.action, row.actorType, row.actorId]),
      ).toEqual([
        ["content.created", "system", null],
        ["content.created", "staff", MEMBER.MODERATOR],
        ["content.created", "system", null],
      ]);
      expect(audits.map(row => row.createdAt)).toEqual([NOW, NOW, NOW]);
      expect(audits[1].metadata).toMatchObject({
        createdAt: CREATED.toISOString(),
        hiddenAt: HIDDEN.toISOString(),
        historical: true,
      });
      expect(JSON.stringify(audits)).not.toContain("Spam");

      const revisions = world.rows(core_content_revisions);
      expect(
        revisions.map(row => [row.createdAt, row.operation, row.version]),
      ).toEqual(Array(3).fill([NOW, "create", 1]));
      expect(revisions[1].snapshot).toMatchObject({
        createdAt: CREATED.toISOString(),
        publication: { status: "published" },
        visibility: { hiddenAt: HIDDEN.toISOString() },
      });
    });
  });

  it("goes away completely with the caller's transaction", async () => {
    await withImportWorld(async world => {
      await expect(
        world.db.transaction(async tx => {
          await world.topics.createHistorical(topicValues, {
            actor,
            state: PUBLIC,
            tx,
          });
          throw new Error("the host failed");
        }),
      ).rejects.toThrow("the host failed");

      for (const table of [
        importTopics.table,
        core_content_revisions,
        core_content_slug_history,
        core_audit_logs,
      ]) {
        expect(world.rows(table)).toEqual([]);
      }
    });
  });

  it("gets today's edit date from the first edit that changes it", async () => {
    await withImportWorld(async world => {
      const { reply, topic } = await importDiscussion(world);
      const dates = () => {
        const { createdAt, publishedAt, updatedAt } = rowOf(
          world,
          importTopics.table,
          topic,
        );

        return { createdAt, publishedAt, updatedAt };
      };
      vi.setSystemTime(LATER);

      await world.topics.update(
        topic,
        { title: topicValues.title },
        { actor: byModerator, expectedVersion: 1 },
      );
      expect(dates()).toEqual({ ...PUBLIC, updatedAt: EDITED });

      await world.topics.update(
        topic,
        { title: "New title" },
        { actor: byModerator, expectedVersion: 1 },
      );
      expect(dates()).toEqual({ ...PUBLIC, updatedAt: LATER });

      await world.replies.unhide(reply, { actor: byModerator });
      expect(rowOf(world, importReplies.table, reply)).toMatchObject({
        ...PUBLIC,
        hiddenAt: null,
        hiddenBy: null,
        hiddenReason: null,
      });
    });
  });
});

describe("a content type without revisions", () => {
  it("stores the same dates, and publishes a draft as of then", async () => {
    await withImportWorld(async world => {
      const notes = importNotes.service(world.c);
      const note = await notes.createHistorical(
        { title: "Published" },
        {
          actor: byModerator,
          state: { ...PUBLIC, hidden: { at: HIDDEN, by: null } },
        },
      );
      const draft = await notes.createHistorical(
        { title: "Draft" },
        { actor: byModerator, state: { createdAt: CREATED } },
      );

      expect(note.revisionId).toBeNull();
      expect(rowOf(world, importNotes.table, note.row.id)).toMatchObject({
        ...PUBLIC,
        hiddenAt: HIDDEN,
        hiddenBy: null,
        updatedAt: PUBLISHED,
      });
      expect(rowOf(world, importNotes.table, draft.row.id)).toMatchObject({
        createdAt: CREATED,
        publishedAt: null,
        status: "draft",
        updatedAt: CREATED,
      });

      vi.setSystemTime(LATER);
      await notes.publish(draft.row.id);
      expect(rowOf(world, importNotes.table, draft.row.id)).toMatchObject({
        createdAt: CREATED,
        publishedAt: LATER,
      });
    });
  });
});

describe("a state that can't be stored", () => {
  const hidden = { at: HIDDEN, by: null };
  const cases: [string, unknown, string, null | string][] = [
    ["no state", undefined, CODES.stateInvalid, null],
    ["no creation date", {}, CODES.stateInvalid, "createdAt"],
    [
      "a date as text",
      { createdAt: "2014-01-01" },
      CODES.stateInvalid,
      "createdAt",
    ],
    [
      "an invalid date",
      { createdAt: at("x") },
      CODES.stateInvalid,
      "createdAt",
    ],
    [
      "a date before year 1",
      { createdAt: new Date(-1e14) },
      CODES.stateInvalid,
      "createdAt",
    ],
    [
      "a column name",
      { ...PUBLIC, hiddenAt: HIDDEN },
      CODES.stateInvalid,
      null,
    ],
    [
      "a hide without a person",
      { ...PUBLIC, hidden: { at: HIDDEN } },
      CODES.stateInvalid,
      "hidden.by",
    ],
    [
      "a reason that is too long",
      { ...PUBLIC, hidden: { ...hidden, reason: "x".repeat(501) } },
      CODES.stateInvalid,
      "hidden.reason",
    ],
    [
      "a future creation",
      { createdAt: FUTURE },
      CODES.dateInFuture,
      "createdAt",
    ],
    [
      "a future publication",
      { createdAt: CREATED, publishedAt: FUTURE },
      CODES.dateInFuture,
      "publishedAt",
    ],
    [
      "a future hide",
      { ...PUBLIC, hidden: { at: FUTURE, by: null } },
      CODES.dateInFuture,
      "hidden.at",
    ],
    [
      "an edit before the creation",
      { ...PUBLIC, updatedAt: BEFORE },
      CODES.stateConflict,
      "updatedAt",
    ],
    [
      "a source's zero as an edit",
      { ...PUBLIC, updatedAt: new Date(0) },
      CODES.stateConflict,
      "updatedAt",
    ],
    [
      "a publication before the creation",
      { createdAt: CREATED, publishedAt: BEFORE },
      CODES.stateConflict,
      "publishedAt",
    ],
    [
      "a closed draft",
      { closed: { at: CLOSED, by: null }, createdAt: CREATED },
      CODES.stateConflict,
      "closed.at",
    ],
    [
      "a close before the publication",
      {
        closed: { at: PUBLISHED, by: null },
        createdAt: CREATED,
        publishedAt: EDITED,
      },
      CODES.stateConflict,
      "closed.at",
    ],
    [
      "a moderator who doesn't exist",
      { ...PUBLIC, closed: { at: CLOSED, by: 999 } },
      CODES.userMissing,
      "closed.by",
    ],
  ];

  it("is refused by code and field, and the transaction still works", async () => {
    await withImportWorld(async world => {
      await world.db.transaction(async tx => {
        for (const [label, state, code, field] of cases) {
          const error: unknown = await world.topics
            .createHistorical(topicValues, {
              actor,
              state: state as ContentHistoricalState,
              tx,
            })
            .catch((reason: unknown) => reason);

          expect(error, label).toBeInstanceOf(ContentHistoricalStateError);
          expect(error, label).toMatchObject({ code, field });
        }
        await world.topics.createHistorical(topicValues, {
          actor,
          state: PUBLIC,
          tx,
        });
      });

      expect(world.rows(importTopics.table)).toHaveLength(1);
      expect(world.rows(core_audit_logs)).toHaveLength(1);
    });
  });

  it("is refused when the content type has no such state", async () => {
    await withImportWorld(async ({ c, replies, rows, topics }) => {
      const label = { title: "Label" };
      const labels = importLabels.service(c);
      const unsupported = (field: null | string) => ({
        code: CODES.unsupported,
        field,
      });

      await expect(
        labels.createHistorical(label, { actor, state: PUBLIC }),
      ).rejects.toMatchObject(unsupported("publishedAt"));
      await expect(
        labels.createHistorical(label, {
          actor,
          state: { createdAt: CREATED, hidden },
        }),
      ).rejects.toMatchObject(unsupported("hidden"));
      await expect(
        replies.createHistorical(
          { body: mentioning([]), topic: 1 },
          { actor, state: { ...PUBLIC, closed: { at: CLOSED, by: null } } },
        ),
      ).rejects.toMatchObject(unsupported("closed"));
      // It would have no first revision.
      await expect(
        importTopics
          .service(c)
          .createHistorical(topicValues, { actor, state: PUBLIC }),
      ).rejects.toMatchObject(unsupported(null));

      // Nothing could say later whose mentions and leftover work these are.
      c.set("core", { ...c.get("core"), contentModels: [] });
      await expect(
        topics.createHistorical(topicValues, { actor, state: PUBLIC }),
      ).rejects.toMatchObject(unsupported(null));
      expect(rows(importTopics.table)).toEqual([]);
      expect(rows(importLabels.table)).toEqual([]);
    });
  });

  it("is refused for a localized type, instead of dating half of it", async () => {
    const { c, rows } = await createArchive();

    await expect(
      archiveGuides
        .service(c)
        .createHistorical({}, { actor, state: { createdAt: CREATED } }),
    ).rejects.toMatchObject({ code: CODES.unsupported, field: null });
    expect(rows(archiveGuides.table)).toEqual([]);
  });
});

describe("no request can write a historical state", () => {
  /** The generated routes, on the world's own services. */
  const mount = async (world: ImportWorld, side: "AdminCP" | "public") => {
    const cache = createTestCache();
    for (const type of ["admin", "moderator"] as const) {
      await grantStaffPermissions(cache, {
        permissions:
          side === "AdminCP"
            ? ROOT_STAFF_PERMISSIONS
            : { permissions: [], root: false, staff: false },
        type,
        userId: side === "AdminCP" ? adminUser.id : MEMBER.AUTHOR,
      });
    }
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      for (const [key, value] of Object.entries(world.c.var)) {
        c.set(key as never, value as never);
      }
      c.set("cache", cache as never);
      if (side === "AdminCP") c.set("admin", { user: adminUser });
      else c.set("user", { id: MEMBER.AUTHOR, roleId: 1 } as never);
      await next();
    });
    const options = { pluginId: IMPORT_PLUGIN_ID };
    const routes: { handler: unknown; route: unknown }[] =
      side === "AdminCP"
        ? buildContentRoutes(importTopics, options)
        : buildContentPublicRoutes(importTopics, options);
    for (const { handler, route } of routes) {
      app.openapi(route as never, handler as never);
    }

    return async (method: string, path: string, body: unknown) =>
      await app.request(path, {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
        method,
      });
  };

  const state = { createdAt: CREATED, publishedAt: PUBLISHED };
  const strays: [string, Record<string, unknown>, Record<string, unknown>?][] =
    [
      ["createdAt", { createdAt: CREATED }],
      ["updatedAt", { updatedAt: EDITED }],
      ["publishedAt", { publishedAt: PUBLISHED }],
      ["hiddenAt", { hiddenAt: HIDDEN }],
      ["closedAt", { closedAt: CLOSED }],
      ["state in the values", { state }],
      ["state beside the values", {}, { state }],
      ["historical beside the values", {}, { historical: state }],
      ["a correction's evidence", {}, { expectedRevisionId: 1 }],
    ];
  // The author is a field of the AdminCP form, and the signed-in member here.
  const { author, ...memberValues } = topicValues;

  it.each([
    ["public", memberValues, "PATCH"],
    ["AdminCP", { ...memberValues, author }, "PUT"],
  ] as const)("through the %s routes", async (side, values, updateMethod) => {
    await withImportWorld(async world => {
      const send = await mount(world, side);
      // The AdminCP sends the values as the body itself.
      const createWith = async (given: object, beside: object = {}) =>
        await send(
          "POST",
          "/",
          side === "AdminCP"
            ? { ...given, ...beside }
            : { values: given, ...beside },
        );
      expect((await createWith(values)).status).toBe(201);
      const [stored] = world.rows(importTopics.table);
      expect(stored).toMatchObject({ createdAt: NOW, updatedAt: NOW });

      for (const [label, inside, beside] of strays) {
        const title = `With ${label}`;
        const create = await createWith(
          { ...values, ...inside, title },
          beside,
        );
        const update = await send(updateMethod, `/${String(stored.id)}`, {
          expectedVersion: stored.version,
          values: { title, ...inside },
          ...beside,
        });

        expect([label, create.status, update.status]).toEqual([
          label,
          400,
          400,
        ]);
      }

      expect(world.rows(importTopics.table)).toEqual([stored]);
      const ordinary = await send(updateMethod, `/${String(stored.id)}`, {
        expectedVersion: stored.version,
        values: { title: "Ordinary edit" },
      });
      expect(ordinary.status).toBe(200);
    });
  });

  it("by a member who has the name of an imported guest", async () => {
    await withImportWorld(async world => {
      const { author: _author, ...guestValues } = topicValues;
      const itemId = await world.db.transaction(async tx => {
        const { row } = await world.topics.createHistorical(guestValues, {
          actor,
          state: PUBLIC,
          tx,
        });
        const { status } = await setContentHistoricalAttribution(
          world.c,
          tx,
          {
            contentTypeId: importTopics.definition.id,
            field: "author",
            itemId: row.id,
          },
          { name: `User ${MEMBER.AUTHOR}`, type: "guest" },
        );
        expect(status).toBe("applied");

        return row.id;
      });
      const before = world.rows(importTopics.table);
      const send = await mount(world, "public");

      const response = await send("PATCH", `/${itemId}`, {
        expectedVersion: 1,
        values: { title: "Mine now" },
      });

      expect(response.status).toBe(403);
      expect(world.rows(importTopics.table)).toEqual(before);
      expect(before[0].author).toBeNull();
    });
  });

  it("through a stray option of an ordinary create", async () => {
    await withImportWorld(async world => {
      const stray = {
        historical: { columns: state },
        state,
        systemValues: state,
      };
      const topic = await world.topics.create(topicValues, {
        actor,
        ...stray,
      });
      const note = await importNotes
        .service(world.c)
        .create({ title: "Note" }, stray as never);

      const draft = {
        createdAt: NOW,
        publishedAt: null,
        status: "draft",
        updatedAt: NOW,
      };
      expect(rowOf(world, importTopics.table, topic.row.id)).toMatchObject(
        draft,
      );
      expect(rowOf(world, importNotes.table, note.id)).toMatchObject(draft);
    });
  });
});

describe("historical record batches", () => {
  it("keeps revisions and maintenance with each row", async () => {
    await withImportWorld(async world => {
      const topics = await world.topics.createHistoricalBatch(
        [
          { state: PUBLIC, values: topicValues },
          {
            state: PUBLIC,
            values: { ...topicValues, title: "Another topic" },
          },
        ],
        { actor },
      );
      expect(topics.map(item => item.row.title)).toEqual([
        "Old topic",
        "Another topic",
      ]);
      const replies = await world.db.transaction(async tx => {
        const insert = vi.spyOn(tx, "insert");
        // PostgreSQL may return rows in another order.
        const reversed = new Proxy(tx, {
          get(target, key) {
            if (key !== "insert") return Reflect.get(target, key) as unknown;

            return (table: typeof importReplies.table) => {
              const builder = target.insert(table);
              if (table !== importReplies.table) return builder;

              return {
                values: (values: (typeof table.$inferInsert)[]) => ({
                  returning: async () =>
                    (await builder.values(values).returning()).toReversed(),
                }),
              };
            };
          },
        });
        const imported = await world.replies.createHistoricalBatch(
          topics.map(({ row }) => ({
            state: PUBLIC,
            values: { body: mentioning([]), topic: row.id },
          })),
          { actor, tx: reversed },
        );
        const tables = insert.mock.calls.map(([table]) => table);
        for (const table of [
          importReplies.table,
          core_content_revisions,
          core_audit_logs,
        ]) {
          expect(tables.filter(value => value === table)).toHaveLength(1);
        }

        return imported;
      });
      expect(replies.map(item => item.row.topic)).toEqual(
        topics.map(item => item.row.id),
      );
      const results = [...topics, ...replies];
      const revisions = world.rows(core_content_revisions);
      expect(revisions).toHaveLength(4);
      for (const { maintenance, revisionId, row } of results) {
        const revision = revisions.find(value => value.id === revisionId);
        expect(revision).toMatchObject({
          itemId: String(row.id),
          snapshot: { historical: true },
          version: 1,
        });
        expect(maintenance.itemId).toBe(String(row.id));
      }
      expect(world.rows(core_audit_logs).map(row => row.revisionId)).toEqual(
        results.map(result => result.revisionId),
      );
      expect(world.queued()).toEqual([]);
    });
  });

  it("rolls back earlier rows when the batch fails", async () => {
    await withImportWorld(async world => {
      const entry = { state: PUBLIC, values: topicValues };
      await expect(
        world.topics.createHistoricalBatch([entry, entry], { actor }),
      ).rejects.toThrow();
      expect(world.rows(importTopics.table)).toEqual([]);
      expect(world.rows(core_content_revisions)).toEqual([]);
      expect(world.rows(core_audit_logs)).toEqual([]);
    });
  });
});
