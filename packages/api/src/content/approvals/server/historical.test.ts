import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import { core_content_submissions } from "@/database/content-submissions";
import { core_moderation_sanctions } from "@/database/warnings";
import {
  BOARD,
  createPolicyWorld,
  POLICY_LIVE,
  POLICY_PLUGIN_ID,
  policyReplies,
  policyReplyRow,
  policyTopicRow,
  policyTopics,
  USER,
} from "@/tests/content-policies";

import type { ContentDatabase } from "../../server/service";

import { submitContentHistoricalDraft } from "./historical";

const TOPIC = policyTopics.definition.id;
const HOUR = 60 * 60_000;
const sentIn = new Date(POLICY_LIVE.getTime() + 2 * HOUR);
const draft = { publishedAt: null, status: "draft" };

const harness = async (options?: Parameters<typeof createPolicyWorld>[0]) => {
  const world = await createPolicyWorld({
    topics: [policyTopicRow(1, BOARD.APPROVE, draft)],
    ...options,
  });
  const core = {
    contentModels: [policyTopics, policyReplies].map(model => ({
      model,
      pluginId: POLICY_PLUGIN_ID,
    })),
  };
  // Without a database: everything has to go through the transaction.
  const c = {
    get: (key: string) => (key === "core" ? core : undefined),
  } as unknown as Context;

  return {
    ...world,
    submit: async ({
      contentTypeId = TOPIC,
      itemId = 1,
      submittedAt = sentIn,
    }: {
      contentTypeId?: string;
      itemId?: number | string;
      submittedAt?: Date;
    } = {}) =>
      await world.memory.db.transaction(
        async tx =>
          await submitContentHistoricalDraft(
            c,
            tx as ContentDatabase,
            { contentTypeId, itemId },
            { submittedAt },
          ),
      ),
  };
};

describe("submitContentHistoricalDraft", () => {
  it("queues a draft with its own date, quietly, and once", async () => {
    const { emitted, submissions, submit } = await harness();

    const result = await submit();

    expect(result).toEqual({
      status: "applied",
      submissionId: expect.any(Number),
    });
    expect(submissions()).toMatchObject([
      {
        authorId: USER.MEMBER,
        containerId: BOARD.APPROVE,
        createdAt: sentIn,
        itemId: "1",
        kind: "create",
        requirement: null,
        status: "pending",
        values: { board: BOARD.APPROVE, title: "Topic 1" },
      },
    ]);
    expect(emitted).toEqual([]);
    await expect(submit()).resolves.toEqual({ ...result, status: "unchanged" });
    expect(submissions()).toHaveLength(1);
  });

  it("orders the queue by those dates, and leaves the decision to moderators", async () => {
    const { rows, send, submit } = await harness({
      replies: [policyReplyRow(5, 2, { author: null, ...draft })],
      topics: [
        policyTopicRow(1, BOARD.APPROVE, draft),
        policyTopicRow(2, BOARD.APPROVE),
        policyTopicRow(3, BOARD.APPROVE, draft),
      ],
    });
    const late = await submit({ itemId: 3 });
    const guest = await submit({
      contentTypeId: policyReplies.definition.id,
      itemId: 5,
      submittedAt: new Date(sentIn.getTime() - HOUR / 2),
    });
    const early = await submit({
      submittedAt: new Date(sentIn.getTime() - HOUR),
    });

    const user = USER.MOD_APPROVE;
    const queue = (await (
      await send("GET", "/moderation/approvals", { user })
    ).json()) as { items: { id: number }[] };
    expect(queue.items.map(({ id }) => id)).toEqual(
      [early, guest, late].map(({ submissionId }) => submissionId),
    );
    const path = `/moderation/approvals/${String(early.submissionId)}`;
    expect((await send("GET", path, { user: USER.MEMBER })).ok).toBe(false);

    const { revision } = (await (await send("GET", path, { user })).json()) as {
      revision: string;
    };
    const approved = await send("POST", `${path}/approve`, {
      body: { revision },
      user,
    });
    expect(approved.status).toBe(200);
    expect(rows(policyTopics.table)[0]).toMatchObject({
      id: 1,
      status: "published",
    });
    // What a moderator decided stays decided.
    await expect(submit()).resolves.toEqual({
      reason: "decided",
      status: "conflict",
      submissionId: early.submissionId,
    });
  });

  it("needs another person while the author's posts are reviewed", async () => {
    const { memory, submissions, submit } = await harness();
    await memory.db.insert(core_moderation_sanctions).values({
      reason: "",
      source: "manual",
      startsAt: POLICY_LIVE,
      type: "content_approval",
      userId: USER.MEMBER,
    });

    await submit();

    expect(submissions()).toMatchObject([{ requirement: "author_sanction" }]);
  });

  it.each([
    [
      "pending",
      "another one waits",
      policyTopicRow(1, BOARD.APPROVE, draft),
      true,
    ],
    ["published", "it is public", policyTopicRow(1, BOARD.OPEN), false],
    [
      "published",
      "it was public",
      policyTopicRow(1, BOARD.OPEN, { status: "draft" }),
      false,
    ],
    [
      "record_gone",
      "somebody deleted it",
      policyTopicRow(2, BOARD.OPEN),
      false,
    ],
  ])("answers %s when %s", async (reason, _, topic, waiting) => {
    const { memory, submissions, submit } = await harness({ topics: [topic] });
    if (waiting) await submit({ submittedAt: new Date(sentIn.getTime() + 1) });
    const before = submissions();

    await expect(submit()).resolves.toMatchObject({
      reason,
      status: "conflict",
    });
    expect(memory.rows(core_content_submissions)).toEqual(before);
  });

  it.each([
    ["an unknown type", { contentTypeId: "test.removed" }, null],
    ["an id that isn't one", { itemId: "1a" }, "itemId"],
    ["no date", { submittedAt: new Date("never") }, "submittedAt"],
    [
      "a date still to come",
      { submittedAt: new Date(Date.now() + HOUR) },
      "submittedAt",
    ],
    [
      "a date before the record's own",
      { submittedAt: new Date(POLICY_LIVE.getTime() - 1) },
      "submittedAt",
    ],
  ])("refuses %s", async (_, target, field) => {
    const { submissions, submit } = await harness();

    await expect(submit(target)).rejects.toMatchObject({
      field,
      name: "ContentHistoricalStateError",
    });
    expect(submissions()).toEqual([]);
  });
});
