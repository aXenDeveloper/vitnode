import type { WSContext } from "hono/ws";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { ContentRefreshServerMessage } from "@/content/live/refresh";
import type { ImportWorld } from "@/tests/historical-import";

import { contentRefreshRoom } from "@/content/live/refresh";
import { core_audit_logs } from "@/database/audit";
import {
  core_content_revisions,
  core_content_slug_history,
} from "@/database/content";
import { core_content_activity } from "@/database/content-activity";
import { core_content_follows } from "@/database/content-follows";
import { core_mentions } from "@/database/mentions";
import { core_notification_events } from "@/database/notifications";
import { core_queue } from "@/database/queue";
import { core_user_follows } from "@/database/user-follows";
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
import { markWebSocketEnabled, wsRegistry } from "@/ws/registry";

import { CONTENT_SYSTEM_ACTOR } from "./actor";
import {
  bindContentAttachment,
  resolveContentAttachmentNode,
  setContentHistoricalAttribution,
} from "./provenance";

const { AUTHOR, FAN, MODERATOR, NEWCOMER, WATCHER } = MEMBER;
const TOPIC = importTopics.definition.id;
const REPLY = importReplies.definition.id;
const PUBLIC = {
  createdAt: new Date("2014-06-01T12:30:00.000Z"),
  publishedAt: new Date("2014-06-01T12:31:00.000Z"),
};
const CLOSED = new Date("2015-03-02T08:00:00.000Z");
const actor = CONTENT_SYSTEM_ACTOR;
const by = (userId: number) => ({ type: "api", userId }) as const;
const topicValues = (mentions: readonly number[], title = "Old topic") => ({
  author: AUTHOR,
  board: IMPORT_BOARD,
  body: mentioning(mentions),
  title,
});

const sockets: WSContext[] = [];

/** An AdminCP list of `contentTypeId` that is open while the import runs. */
const watchList = (contentTypeId: string) => {
  const received: ContentRefreshServerMessage[] = [];
  const ws = {
    send: (raw: string) => {
      received.push(
        (JSON.parse(raw) as { data: ContentRefreshServerMessage }).data,
      );
    },
  } as unknown as WSContext;
  wsRegistry.add(ws, null);
  wsRegistry.join(
    ws,
    contentRefreshRoom({ contentTypeId, kind: "admin" }),
    "tab",
  );
  sockets.push(ws);

  return received;
};

beforeAll(() => {
  markWebSocketEnabled();
});

afterEach(() => {
  for (const ws of sockets.splice(0)) wsRegistry.remove(ws);
  vi.restoreAllMocks();
});

const mentionsIn = ({ rows }: ImportWorld) =>
  rows(core_mentions).map(row => [
    row.targetType,
    row.userId,
    row.actorId,
    row.notified,
  ]);

/**
 * A closed topic, a guest's reply with a name and a file, a hidden reply and a
 * draft, in one transaction, each mentioning members.
 */
const importDiscussion = async (world: ImportWorld, { fail = false } = {}) =>
  await world.db.transaction(async tx => {
    const topic = await world.topics.createHistorical(
      // The author, and somebody who never had an account here.
      topicValues([FAN, WATCHER, AUTHOR, 999]),
      {
        actor,
        state: { ...PUBLIC, closed: { at: CLOSED, by: MODERATOR } },
        tx,
      },
    );
    const attachment = await resolveContentAttachmentNode(
      world.c,
      tx,
      IMPORT_FILE,
    );
    if (attachment.status === "refused") throw new Error(attachment.code);
    const guest = await world.replies.createHistorical(
      {
        body: mentioning([MODERATOR, FAN], { nodes: [attachment.node] }),
        topic: topic.row.id,
      },
      // Mentioned by the guest, and the one who runs the import.
      { actor: { type: "staff", userId: MODERATOR }, state: PUBLIC, tx },
    );
    const target = { contentTypeId: REPLY, itemId: guest.row.id };
    const named = await setContentHistoricalAttribution(
      world.c,
      tx,
      { ...target, field: "author" },
      { name: "Kasia", type: "guest" },
    );
    const bound = await bindContentAttachment(
      world.c,
      tx,
      { ...target, field: "body" },
      IMPORT_FILE,
    );
    expect([named.status, bound.status]).toEqual(["applied", "applied"]);
    const hidden = await world.replies.createHistorical(
      { author: AUTHOR, body: mentioning([FAN]), topic: topic.row.id },
      {
        actor,
        state: { ...PUBLIC, hidden: { at: CLOSED, by: MODERATOR } },
        tx,
      },
    );
    const draft = await world.topics.createHistorical(
      topicValues([FAN], "Old draft"),
      { actor, state: { createdAt: PUBLIC.createdAt }, tx },
    );
    if (fail) throw new Error("the host failed");

    return { draft, guest, hidden, topic };
  });

describe("importing an old discussion", () => {
  it("reaches nobody, and says what is left to do", async () => {
    const lists = [watchList(TOPIC), watchList(REPLY)];

    const { imported, spies, world } = await withImportWorld(
      async (opened, observed) => ({
        imported: await importDiscussion(opened),
        spies: observed,
        world: opened,
      }),
    );

    // The context has ended, so work left for "after the response" ran too.
    expect(spies.events).toEqual([]);
    expect(world.rows(core_queue)).toEqual([]);
    expect(world.rows(core_notification_events)).toEqual([]);
    expect(spies.email).not.toHaveBeenCalled();
    expect(spies.ai).not.toHaveBeenCalled();
    expect(spies.search).not.toHaveBeenCalled();
    expect(lists).toEqual([[], []]);
    // Whoever wrote it or is mentioned in it doesn't start following it.
    expect(world.rows(core_content_follows)).toHaveLength(1);
    expect(world.rows(core_user_follows)).toHaveLength(1);

    const maintenance = (
      contentTypeId: string,
      itemId: number,
      work: string[],
    ) => ({
      contentTypeId,
      itemId: String(itemId),
      pluginId: IMPORT_PLUGIN_ID,
      v: 1,
      work,
    });
    const { draft, guest, hidden, topic } = imported;
    expect(topic.maintenance).toEqual(
      maintenance(TOPIC, topic.row.id, ["publicReads", "search"]),
    );
    expect(guest.maintenance).toEqual(
      maintenance(REPLY, guest.row.id, ["publicReads"]),
    );
    expect(hidden.maintenance).toEqual(maintenance(REPLY, hidden.row.id, []));
    expect(draft.maintenance).toEqual(
      maintenance(TOPIC, draft.row.id, ["search"]),
    );
  });

  it("stores who was mentioned and when the topic was closed", async () => {
    await withImportWorld(async world => {
      const { topic } = await importDiscussion(world);

      expect(mentionsIn(world)).toEqual([
        [TOPIC, FAN, AUTHOR, false],
        [TOPIC, WATCHER, AUTHOR, false],
        // By a guest, whoever ran the import. The draft mentions nobody yet.
        [REPLY, MODERATOR, null, false],
        [REPLY, FAN, null, false],
        [REPLY, FAN, AUTHOR, false],
      ]);
      expect(world.rows(core_content_activity)).toMatchObject([
        {
          action: "closed",
          actorId: MODERATOR,
          createdAt: CLOSED,
          itemId: String(topic.row.id),
        },
      ]);
    });
  });

  it("leaves nothing pending when the caller's transaction fails", async () => {
    await withImportWorld(async (world, spies) => {
      await expect(importDiscussion(world, { fail: true })).rejects.toThrow(
        "the host failed",
      );

      const { attributions, fileBindings } = importReplies.provenanceTables;
      for (const table of [
        importTopics.table,
        importReplies.table,
        attributions,
        fileBindings,
        core_mentions,
        core_content_activity,
        core_content_revisions,
        core_content_slug_history,
        core_audit_logs,
        core_queue,
        core_notification_events,
      ]) {
        if (!table) throw new Error("Replies keep both side tables.");
        expect(world.rows(table)).toEqual([]);
      }
      expect(spies.events).toEqual([]);
    });
  });

  it("is not announced by the ordinary follow-ups either", async () => {
    await withImportWorld(async (world, spies) => {
      const { topic } = await importDiscussion(world);

      await world.announce(importTopics, topic);

      expect(spies.events).toEqual([]);
      expect(world.queued()).toEqual([]);
    });
  });
});

describe("an ordinary write after the import", () => {
  it("tells only the member an edit adds", async () => {
    await withImportWorld(async world => {
      const { topic } = await importDiscussion(world);
      const save = async (
        values: Parameters<typeof world.topics.update>[1],
        expectedVersion: number,
      ) => {
        await world.announce(
          importTopics,
          await world.topics.update(topic.row.id, values, {
            actor: by(MODERATOR),
            expectedVersion,
          }),
        );
        await world.drain();
      };

      await save({ body: mentioning([FAN, WATCHER], { text: "Typo" }) }, 1);
      expect(world.sent()).toEqual([]);

      await save({ body: mentioning([FAN, WATCHER, NEWCOMER]) }, 2);
      expect(world.sent()).toEqual([["core.mention", [NEWCOMER]]]);

      await save({ body: mentioning([FAN, WATCHER, NEWCOMER]) }, 3);
      await save({ title: "Renamed" }, 4);
      expect(world.sent()).toHaveLength(1);
    });
  });

  it("tells nobody when it only shows the record again", async () => {
    await withImportWorld(async world => {
      const { hidden, topic } = await importDiscussion(world);
      const options = { actor: by(MODERATOR) };

      await world.announce(
        importReplies,
        await world.replies.unhide(hidden.row.id, options),
      );
      await world.announce(
        importTopics,
        await world.topics.unpublish(topic.row.id, options),
      );
      await world.announce(
        importTopics,
        await world.topics.publish(topic.row.id, options),
      );
      // Without the tasks there would be nothing to stay silent about.
      expect(world.queued()).not.toEqual([]);
      await world.drain();

      expect(world.sent()).toEqual([]);
    });
  });

  // A guest's text has no author, so whoever saves it counts as the one who
  // mentions, and is left out of the mentions they would be told about.
  it("keeps quiet about a member who edits a guest's text that mentions them", async () => {
    await withImportWorld(async world => {
      const { guest } = await importDiscussion(world);
      const saveAs = async (
        userId: number,
        text: string,
        expectedVersion: number,
      ) => {
        world.c.set("user", { id: userId } as never);
        await world.announce(
          importReplies,
          await world.replies.update(
            guest.row.id,
            { body: mentioning([MODERATOR, FAN], { text }) },
            { actor: by(userId), expectedVersion },
          ),
        );
        await world.drain();
      };

      await saveAs(MODERATOR, "First edit", 1);
      expect(mentionsIn(world)).toContainEqual([REPLY, MODERATOR, null, false]);
      await saveAs(WATCHER, "Second edit", 2);

      expect(world.sent()).toEqual([]);
    });
  });

  it("announces an imported draft when it is first published", async () => {
    await withImportWorld(async (world, spies) => {
      const { draft } = await importDiscussion(world);

      await world.announce(
        importTopics,
        await world.topics.publish(draft.row.id, { actor: by(MODERATOR) }),
      );
      await world.drain();

      expect(spies.events).toContain(`content.${TOPIC}.published`);
      expect(world.sent()).toEqual(
        expect.arrayContaining([
          ["core.mention", [FAN]],
          ["test.board_topic", [WATCHER]],
        ]),
      );
    });
  });
});

describe("a member publishing while the import runs", () => {
  it("is announced as always, and the import still isn't", async () => {
    const list = watchList(TOPIC);
    const { ids, spies, world } = await withImportWorld(
      async (opened, observed) => {
        const publish = async () => {
          const created = await opened.topics.create(
            topicValues([NEWCOMER], "Live topic"),
            { actor: by(AUTHOR) },
          );
          await opened.announce(importTopics, created);
          await opened.announce(
            importTopics,
            await opened.topics.publish(created.row.id, { actor: by(AUTHOR) }),
          );

          return created.row.id;
        };
        const [live, old] = await Promise.all([
          publish(),
          opened.topics.createHistorical(topicValues([FAN, WATCHER]), {
            actor,
            state: PUBLIC,
          }),
        ]);

        const itemIds = opened.queued().map(({ payload }) => payload.itemId);
        expect(new Set(itemIds)).toEqual(new Set([String(live)]));
        await opened.drain();

        return {
          ids: { live, old: old.row.id },
          spies: observed,
          world: opened,
        };
      },
    );

    expect(spies.events.filter(name => name.startsWith("content."))).toEqual([
      `content.${TOPIC}.created`,
      `content.${TOPIC}.published`,
    ]);
    expect(world.sent().toSorted(([a], [b]) => a.localeCompare(b))).toEqual([
      ["core.mention", [NEWCOMER]],
      ["test.board_topic", [WATCHER]],
      ["test.member_topic", [FAN]],
    ]);
    // Each boundary the import has to stay away from does answer here.
    expect(spies.ai).toHaveBeenCalled();
    expect(spies.search).toHaveBeenCalled();
    expect(list.length).toBeGreaterThan(0);
    expect(ids.old).not.toBe(ids.live);
    expect(
      world.rows(importTopics.table).find(row => row.id === ids.old),
    ).toMatchObject(PUBLIC);
  });
});
