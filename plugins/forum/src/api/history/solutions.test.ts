import { core_audit_logs } from "@vitnode/api/database/audit";
import { core_content_activity } from "@vitnode/api/database/content-activity";
import { core_notification_events } from "@vitnode/api/database/notifications";
import { describe, expect, it } from "vitest";

import { forum_topic_solutions } from "@/database/solutions";
import { manifest } from "@/manifest.gen";
import {
  createForumSite,
  DECIDED,
  FORUM,
  OLD,
  PUBLIC,
  REPLIED,
  USER,
} from "@/tests/forum-site";

import { type HistoricalSolution, insertHistoricalSolution } from "./solutions";

const HIDDEN = {
  createdAt: REPLIED,
  hidden: { at: DECIDED, by: null },
  publishedAt: REPLIED,
};

const setUp = async () => {
  const site = createForumSite();
  const topic = await site.importTopic();
  const reply = await site.importReply(topic.id);
  const solution = {
    at: DECIDED,
    by: USER.STARTER,
    commentId: reply,
    topicId: topic.id,
  };

  return {
    ...site,
    accept: async (values: Partial<HistoricalSolution> = {}) =>
      await site.inTransaction(
        async (c, tx) =>
          await insertHistoricalSolution(c, tx, { ...solution, ...values }),
      ),
    entries: () =>
      site
        .rows(core_audit_logs)
        .filter(({ action }) => action === "solution.selected"),
    path: `/${manifest.id}/forum/topics/${topic.id}/solution`,
    reply,
    solution,
    topicId: topic.id,
  };
};

describe("the accepted answer of an old topic", () => {
  it.each([null, USER.STARTER])(
    "keeps its date, chosen by %s, and tells nobody",
    async by => {
      const site = await setUp();

      await expect(site.accept({ by })).resolves.toMatchObject({
        maintenance: {
          itemId: String(site.topicId),
          work: ["publicReads"],
        },
        status: "applied",
      });

      expect(site.rows(forum_topic_solutions)).toMatchObject([
        {
          commentId: site.reply,
          selectedAt: DECIDED,
          selectedById: by,
          version: 1,
        },
      ]);
      expect(site.rows(core_content_activity)).toMatchObject([
        { action: "solution_selected", actorId: by, createdAt: DECIDED },
      ]);
      expect(site.entries()).toMatchObject([
        { actorType: "system", metadata: { historical: true } },
      ]);
      const read = await site.request("GET", site.path);
      expect(JSON.stringify(read.body)).toContain(DECIDED.toISOString());
      expect(site.rows(core_notification_events)).toEqual([]);
      expect([site.events, site.outside]).toEqual([[], []]);
    },
  );

  it("is written once, and gives way to what people choose here", async () => {
    const site = await setUp();
    const better = await site.importReply(site.topicId);
    await site.accept();
    await expect(site.accept()).resolves.toEqual({ status: "unchanged" });
    expect(site.entries()).toHaveLength(1);

    const chosen = await site.request("PUT", site.path, {
      as: USER.STARTER,
      body: { commentId: better, expectedVersion: 1 },
    });
    expect(chosen.status).toBe(200);
    // Ordinary again: an event, and a notification for whoever helped.
    expect(site.events).toEqual(["forum.topic.solution_selected"]);
    expect(site.rows(core_notification_events)).toHaveLength(1);
    await expect(site.accept()).resolves.toEqual({
      commentId: better,
      reason: "selected",
      status: "conflict",
    });

    const cleared = await site.request(
      "DELETE",
      `${site.path}?expectedVersion=2`,
      { as: USER.STARTER },
    );
    expect(cleared.status).toBe(200);
    await expect(site.accept()).resolves.toEqual({
      reason: "cleared",
      status: "conflict",
    });
    expect(site.rows(forum_topic_solutions)).toMatchObject([
      { commentId: null, version: 3 },
    ]);
  });

  it("can wait in a hidden topic", async () => {
    const site = await setUp();
    const hidden = await site.importTopic({
      state: { ...PUBLIC, hidden: { at: DECIDED, by: null } },
    });
    const commentId = await site.importReply(hidden.id);

    await expect(
      site.accept({ commentId, topicId: hidden.id }),
    ).resolves.toMatchObject({ status: "applied" });
    expect(
      (
        await site.request(
          "GET",
          `/${manifest.id}/forum/topics/${hidden.id}/solution`,
        )
      ).status,
    ).toBe(404);
  });

  it.each<
    [
      string,
      string,
      null | string,
      (site: Awaited<ReturnType<typeof setUp>>) => object | Promise<object>,
    ]
  >([
    [
      "of another topic",
      "answer_elsewhere",
      "commentId",
      async site => ({
        commentId: await site.importReply((await site.importTopic()).id),
      }),
    ],
    ["nobody wrote", "answer_unknown", "commentId", () => ({ commentId: 999 })],
    [
      "that is hidden",
      "answer_ineligible",
      "commentId",
      async site => ({
        commentId: await site.importReply(site.topicId, { state: HIDDEN }),
      }),
    ],
    [
      "below a hidden one",
      "answer_ineligible",
      "commentId",
      async site => ({
        commentId: await site.importReply(site.topicId, {
          parent: await site.importReply(site.topicId, { state: HIDDEN }),
        }),
      }),
    ],
    [
      "that is still a draft",
      "answer_ineligible",
      "commentId",
      async site => ({
        commentId: await site.importReply(site.topicId, {
          state: { createdAt: REPLIED },
        }),
      }),
    ],
    [
      "accepted before it was written",
      "date_conflict",
      "at",
      () => ({ at: OLD }),
    ],
    [
      "accepted tomorrow",
      "date_in_future",
      "at",
      () => ({ at: new Date("2999-01-01") }),
    ],
    ["accepted by nobody we know", "member_unknown", "by", () => ({ by: 999 })],
    [
      "that was only helpful",
      "not_allowed",
      "helpful",
      () => ({ helpful: true }),
    ],
    [
      "in a forum without answers",
      "solutions_disabled",
      "topicId",
      async site => {
        const { id } = await site.importTopic({ forum: FORUM.LOUNGE });

        return { commentId: await site.importReply(id), topicId: id };
      },
    ],
    [
      "of a draft",
      "topic_unpublished",
      "topicId",
      async site => {
        const { id } = await site.importTopic({ state: { createdAt: OLD } });

        return { topicId: id };
      },
    ],
  ])("is never one %s", async (_label, code, field, wrong) => {
    const site = await setUp();
    const values = { ...site.solution, ...(await wrong(site)) };

    await site.inTransaction(async (c, tx) => {
      await expect(
        insertHistoricalSolution(c, tx, values),
      ).rejects.toMatchObject({ code, field });
      expect(site.rows(forum_topic_solutions)).toEqual([]);
      await insertHistoricalSolution(c, tx, site.solution);
    });
    expect(site.entries()).toHaveLength(1);
  });

  it("goes away with the caller's transaction", async () => {
    const site = await setUp();

    await expect(
      site.inTransaction(async (c, tx) => {
        await insertHistoricalSolution(c, tx, site.solution);
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");

    expect(site.rows(forum_topic_solutions)).toEqual([]);
    expect(site.rows(core_content_activity)).toEqual([]);
    expect(site.entries()).toEqual([]);
  });
});
