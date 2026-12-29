import { core_audit_logs } from "@vitnode/api/database/audit";
import { core_content_activity } from "@vitnode/api/database/content-activity";
import { expect, it } from "vitest";

import { forum_topic_pins } from "@/database/pins";
import { manifest } from "@/manifest.gen";
import { createForumSite, DECIDED, OLD, USER } from "@/tests/forum-site";

import { insertHistoricalPin } from "./pins";

const setUp = () => {
  const site = createForumSite();

  return {
    ...site,
    pin: async (topicId: number, values: object = {}) =>
      await site.inTransaction(
        async (c, tx) =>
          await insertHistoricalPin(c, tx, {
            at: DECIDED,
            by: null,
            topicId,
            ...values,
          }),
      ),
    setPinned: async (topicId: number, pinned: boolean) =>
      await site.request("PUT", `/${manifest.id}/forum/topics/${topicId}/pin`, {
        as: USER.MODERATOR,
        body: { pinned },
      }),
    timeline: () =>
      site
        .rows(core_content_activity)
        .map(({ action, actorId, createdAt }) => [action, actorId, createdAt]),
  };
};

it("tracks a query on the wrong connection during an import", async () => {
  const { inTransaction, outside } = createForumSite();

  await inTransaction(async c => {
    await c.get("db").select().from(forum_topic_pins);
  });

  expect(outside).toEqual(["select"]);
});

it("dates the pin and its timeline entry, and tells nobody", async () => {
  const { events, importTopic, outside, pin, rows, timeline } = setUp();
  const { id } = await importTopic();
  const audited = rows(core_audit_logs);

  const result = await pin(id);

  expect(result).toEqual({
    maintenance: {
      contentTypeId: "forum.topic",
      itemId: String(id),
      pluginId: manifest.id,
      v: 1,
      work: ["publicReads"],
    },
    status: "applied",
  });
  expect(rows(forum_topic_pins)).toEqual([
    { pinnedAt: DECIDED, pinnedById: null, topicId: id },
  ]);
  expect(timeline()).toEqual([["pinned", null, DECIDED]]);
  expect(rows(core_audit_logs)).toEqual(audited);
  expect([events, outside]).toEqual([[], []]);
});

it("is written once, and never over a moderator's decision", async () => {
  const { events, importTopic, pin, rows, setPinned, timeline } = setUp();
  const { id } = await importTopic();
  const other = await importTopic();
  await pin(id, { by: USER.MODERATOR });

  await expect(pin(id)).resolves.toEqual({ status: "unchanged" });
  await expect(pin(id, { at: OLD })).resolves.toEqual({
    reason: "pinned",
    status: "conflict",
  });
  expect(timeline()).toHaveLength(1);

  expect((await setPinned(id, false)).status).toBe(200);
  await expect(pin(id)).resolves.toEqual({
    reason: "unpinned",
    status: "conflict",
  });
  expect((await setPinned(other.id, true)).status).toBe(200);
  await expect(pin(other.id)).resolves.toMatchObject({ reason: "pinned" });
  expect(rows(forum_topic_pins)).toMatchObject([{ topicId: other.id }]);
  // The moderator's own clicks are announced as always.
  expect(events).toEqual(["forum.topic.unpinned", "forum.topic.pinned"]);
});

it.each([
  ["a draft", { createdAt: OLD }],
  [
    "a hidden topic",
    { createdAt: OLD, hidden: { at: DECIDED, by: null }, publishedAt: OLD },
  ],
])("pins %s, as a moderator may", async (_label, state) => {
  const { importTopic, pin } = setUp();
  const { id } = await importTopic({ state });

  await expect(pin(id)).resolves.toMatchObject({ status: "applied" });
});

it("goes away with the caller's transaction", async () => {
  const { importTopic, inTransaction, rows } = setUp();
  const { id } = await importTopic();

  await expect(
    inTransaction(async (c, tx) => {
      await insertHistoricalPin(c, tx, { at: DECIDED, by: null, topicId: id });
      throw new Error("the host failed");
    }),
  ).rejects.toThrow("the host failed");

  expect(rows(forum_topic_pins)).toEqual([]);
  expect(rows(core_content_activity)).toEqual([]);
});

it.each<[string, object, string, string]>([
  ["before its topic", { at: new Date(0) }, "date_conflict", "at"],
  ["to come", { at: new Date("2999-01-01") }, "date_in_future", "at"],
  ["by nobody we know", { by: 999 }, "member_unknown", "by"],
  ["that doesn't say by whom", { by: undefined }, "invalid", "by"],
  ["for the whole site", { global: true }, "not_allowed", "global"],
])(
  "refuses a pin %s, and the transaction goes on",
  async (_l, wrong, code, field) => {
    const { importTopic, inTransaction, rows } = setUp();
    const { id } = await importTopic();
    const pin = { at: DECIDED, by: null, topicId: id };

    await inTransaction(async (c, tx) => {
      await expect(
        insertHistoricalPin(c, tx, { ...pin, ...wrong }),
      ).rejects.toMatchObject({ code, field });
      expect(rows(forum_topic_pins)).toEqual([]);
      await insertHistoricalPin(c, tx, pin);
    });
    expect(rows(forum_topic_pins)).toHaveLength(1);
  },
);

it("needs a transaction and a topic", async () => {
  const { pin, script } = setUp();

  await expect(pin(999)).resolves.toEqual({
    reason: "topic_gone",
    status: "conflict",
  });
  await expect(
    script(
      async c =>
        await insertHistoricalPin(c, c.get("db"), {
          at: DECIDED,
          by: null,
          topicId: 1,
        }),
    ),
  ).rejects.toMatchObject({ code: "transaction_required" });
});
