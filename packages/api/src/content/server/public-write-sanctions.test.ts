import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_moderation_word_filters } from "@/database/content-filters";
import { core_content_submissions } from "@/database/content-submissions";
import { core_moderation_sanctions } from "@/database/warnings";
import {
  BOARD,
  createPolicyWorld,
  policyReplies,
  policyReplyRow,
  policyTopicRow,
  policyTopics,
  USER,
} from "@/tests/content-policies";

const OWN = 10;
const OTHERS = 11;
const DRAFT = 12;
const REPLY = 20;

type World = Awaited<ReturnType<typeof world>>;

/** Everyone in `sanctioned` carries the sanction on their account. */
const world = async (
  type: null | SanctionType,
  {
    board = BOARD.OPEN,
    sanctioned = [USER.MEMBER, USER.MOD_OPEN],
  }: { board?: number; sanctioned?: number[] } = {},
) => {
  const h = await createPolicyWorld({
    replies: [policyReplyRow(REPLY, OWN)],
    topics: [
      policyTopicRow(OWN, board),
      policyTopicRow(OTHERS, board, { author: USER.OTHER_MEMBER }),
      policyTopicRow(DRAFT, board, { publishedAt: null, status: "draft" }),
    ],
  });
  if (type) {
    await h.memory.db.insert(core_moderation_sanctions).values(
      sanctioned.map(userId => ({
        endsAt: null,
        revokedAt: null,
        source: "manual" as const,
        startsAt: new Date(0),
        type,
        userId,
      })),
    );
  }
  await h.memory.db.insert(core_moderation_word_filters).values({
    action: "moderate",
    enabled: true,
    hits: 0,
    match: "word",
    pattern: "casino",
  });

  return {
    ...h,
    approve: async (id: unknown, user: number) => {
      const path = `/moderation/approvals/${String(id)}`;
      const { revision } = (await (
        await h.send("GET", path, { user })
      ).json()) as { revision: string };

      return await h.send("POST", `${path}/approve`, {
        body: { revision },
        user,
      });
    },
    create: async (user: number = USER.MEMBER, title = "A new topic") =>
      await h.send("POST", "/topics", {
        body: { values: { board, title } },
        user,
      }),
    edit: async (
      id: number,
      user: number = USER.MEMBER,
      title = "Edited title",
    ) =>
      await h.send("PATCH", `/topics/${id}`, {
        body: { expectedVersion: 1, values: { title } },
        user,
      }),
    lift: async () => {
      await h.memory.db
        .update(core_moderation_sanctions)
        .set({ revokedAt: new Date() });
    },
    reply: async (user: number = USER.MEMBER, body = "A reply") =>
      await h.send("POST", "/replies", {
        body: { values: { body, topic: OWN } },
        user,
      }),
    topic: (id: number) =>
      h.rows(policyTopics.table).find(row => row.id === id),
  };
};

const issuesOf = async (response: Response) => ({
  issues: (
    (await response.json()) as { issues: { code: string }[] }
  ).issues.map(({ code }) => code),
  status: response.status,
});

const stateOf = (h: World) => [
  h.rows(policyTopics.table),
  h.rows(policyReplies.table),
  h.submissions(),
  h.rows(core_moderation_word_filters),
  h.events(),
];

describe("a posting restriction", () => {
  it.each<[string, (h: World) => Promise<Response>]>([
    ["a new topic", async h => await h.create(USER.MEMBER, "Best casino")],
    ["a reply", async h => await h.reply(USER.MEMBER, "Best casino")],
    [
      "an edit of their own topic",
      async h => await h.edit(OWN, USER.MEMBER, "Best casino"),
    ],
    ["an edit of their own draft", async h => await h.edit(DRAFT)],
    [
      "opening their own topic for editing",
      async h =>
        await h.send("GET", `/topics/${OWN}/edit`, { user: USER.MEMBER }),
    ],
    [
      "a topic of a moderator who may approve there",
      async h => await h.create(USER.MOD_OPEN),
    ],
  ])("refuses %s before anything happens", async (_, write) => {
    const h = await world("posting_restriction");
    const before = stateOf(h);

    expect(await issuesOf(await write(h))).toEqual({
      issues: ["posting_restricted"],
      status: 403,
    });
    expect(stateOf(h)).toEqual(before);
  });

  it("leaves moderating what others wrote alone", async () => {
    const h = await world("posting_restriction");

    expect((await h.edit(OTHERS, USER.MOD_OPEN)).status).toBe(200);
    expect(h.topic(OTHERS)?.title).toBe("Edited title");
    expect(h.submissions()).toEqual([]);
  });

  it("shows in what the member may do with each record", async () => {
    const h = await world("posting_restriction");
    const flags = async (user: number) => {
      const response = await h.send(
        "GET",
        `/topics/permissions?ids=${OWN},${OTHERS}`,
        { user },
      );

      return (
        (await response.json()) as {
          items: {
            canComment: boolean;
            canCreate: boolean;
            canEdit: boolean;
          }[];
        }
      ).items.map(({ canComment, canCreate, canEdit }) => [
        canComment,
        canCreate,
        canEdit,
      ]);
    };

    expect(await flags(USER.MEMBER)).toEqual([
      [false, false, false],
      [false, false, false],
    ]);
    expect(await flags(USER.OTHER_MEMBER)).toEqual([
      [true, true, false],
      [true, true, true],
    ]);
  });
});

describe("content that needs approval", () => {
  it.each<[string, number, string, unknown]>([
    ["a member", USER.MEMBER, "A new topic", null],
    ["a moderator who may approve there", USER.MOD_OPEN, "A new topic", null],
    [
      "a member whose text a filter caught too",
      USER.MEMBER,
      "Best casino",
      [{ code: "filtered_word", words: ["casino"] }],
    ],
  ])(
    "holds a new topic of %s in one submission",
    async (_, user, title, filterReasons) => {
      const h = await world("content_approval");

      const response = await h.create(user, title);
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({
        approval: { kind: "create", status: "pending" },
        status: "draft",
      });
      expect(h.submissions()).toEqual([
        expect.objectContaining({
          authorId: user,
          filterReasons,
          kind: "create",
          requirement: "author_sanction",
          status: "pending",
        }),
      ]);
      expect(h.events()).toContain("content.approval.submitted");
      expect(h.events()).not.toContain("content.test.policy-topic.published");
    },
  );

  it("holds a reply, which has no container policy to do it", async () => {
    const h = await world("content_approval");

    expect(await (await h.reply()).json()).toMatchObject({ status: "draft" });
    expect(h.submissions()).toEqual([
      expect.objectContaining({ requirement: "author_sanction" }),
    ]);
  });

  it.each([
    ["the author", USER.MEMBER, OWN],
    ["an author who moderates there", USER.MOD_OPEN, 13],
  ])("turns an edit by %s into one proposal", async (_, user, id) => {
    const h = await world("content_approval");
    await h.memory.db
      .insert(policyTopics.table)
      .values(policyTopicRow(13, BOARD.OPEN, { author: USER.MOD_OPEN }));
    const live = h.topic(id);

    expect((await h.edit(id, user, "First casino")).status).toBe(200);
    expect((await h.edit(id, user, "Second casino")).status).toBe(200);

    expect(h.topic(id)).toEqual(live);
    expect(
      h.submissions().map(({ kind, requirement, status, values }) => ({
        kind,
        requirement,
        status,
        title: (values as { title: string }).title,
      })),
    ).toEqual([
      {
        kind: "edit",
        requirement: "author_sanction",
        status: "superseded",
        title: "First casino",
      },
      {
        kind: "edit",
        requirement: "author_sanction",
        status: "pending",
        title: "Second casino",
      },
    ]);
  });

  it("keeps a draft nobody submitted private", async () => {
    const h = await world("content_approval");

    expect((await h.edit(DRAFT)).status).toBe(200);

    expect(h.topic(DRAFT)).toMatchObject({
      status: "draft",
      title: "Edited title",
    });
    expect(h.submissions()).toEqual([]);
  });

  it("sends a rejected topic back to the queue when its author changes it", async () => {
    const h = await world("content_approval");
    const { id } = (await (await h.create()).json()) as { id: number };
    await h.memory.db
      .update(core_content_submissions)
      .set({ status: "rejected" });

    expect((await h.edit(id)).status).toBe(200);

    expect(
      h.submissions().map(({ requirement, status }) => [requirement, status]),
    ).toEqual([
      ["author_sanction", "rejected"],
      ["author_sanction", "pending"],
    ]);
    expect(h.topic(id)?.status).toBe("draft");
  });

  it("writes nothing when the transaction fails", async () => {
    const h = await world("content_approval");
    const before = stateOf(h);
    const { transaction } = h.memory.db;
    vi.spyOn(h.memory.db, "transaction").mockImplementationOnce(
      async run =>
        await transaction(async tx => {
          await run(tx);
          throw new Error("connection lost");
        }),
    );

    expect((await h.create()).status).toBe(500);
    expect(stateOf(h)).toEqual(before);
  });
});

describe("rules the queue does not get around", () => {
  it.each<[string, number, (h: World) => Promise<Response>, string]>([
    [
      "a board only moderators post in",
      BOARD.MODERATORS,
      async h => await h.create(),
      "moderators_only",
    ],
    [
      "a topic whose edit window is over",
      BOARD.LOCKED,
      async h => await h.edit(OWN),
      "edit_window_closed",
    ],
  ])("still refuses %s", async (_, board, write, issue) => {
    const h = await world("content_approval", { board });

    expect(await issuesOf(await write(h))).toEqual({
      issues: [issue],
      status: 403,
    });
    expect(h.submissions()).toEqual([]);
  });

  it("still refuses someone else's topic", async () => {
    const h = await world("content_approval");

    expect((await h.edit(OTHERS)).status).toBe(403);
    expect(h.submissions()).toEqual([]);
  });
});

describe("deciding what a sanction sent to review", () => {
  it.each([
    ["while it lasts", false],
    ["after it was lifted", true],
  ])("is never up to its author %s", async (_, lifted) => {
    const h = await world("content_approval");
    const { id } = (await (await h.create(USER.MOD_OPEN)).json()) as {
      id: number;
    };
    const [submission] = h.submissions();
    if (lifted) await h.lift();
    expect(h.topic(id)?.status).toBe("draft");

    const detail = await h.send(
      "GET",
      `/moderation/approvals/${String(submission?.id)}`,
      { user: USER.MOD_OPEN },
    );
    expect(await detail.json()).toMatchObject({
      canApprove: false,
      requirement: "author_sanction",
    });
    const own = await h.approve(submission?.id, USER.MOD_OPEN);
    expect(own.status).toBe(403);
    expect(await own.json()).toMatchObject({ error: "forbidden" });
    expect(h.topic(id)?.status).toBe("draft");

    const other = async () =>
      (await h.approve(submission?.id, USER.MOD_OPEN_TREE)).status;
    expect([await other(), await other()]).toEqual([200, 409]);
    expect(h.topic(id)?.status).toBe("published");
    for (const name of [
      "content.test.policy-topic.published",
      "content.approval.approved",
    ]) {
      expect(h.events().filter(event => event === name)).toHaveLength(1);
    }
  });

  it("covers what its author had sent before, while it lasts", async () => {
    const h = await world(null, { board: BOARD.APPROVE });
    await h.create();
    await h.memory.db
      .update(core_content_submissions)
      .set({ authorId: USER.MOD_APPROVE });
    await h.memory.db.insert(core_moderation_sanctions).values({
      endsAt: null,
      source: "manual",
      startsAt: new Date(0),
      type: "content_approval",
      userId: USER.MOD_APPROVE,
    });
    const [submission] = h.submissions();
    expect(submission?.requirement ?? null).toBeNull();

    expect((await h.approve(submission?.id, USER.MOD_APPROVE)).status).toBe(
      403,
    );
    await h.lift();
    expect((await h.approve(submission?.id, USER.MOD_APPROVE)).status).toBe(
      200,
    );
  });

  it("lets its author turn it down", async () => {
    const h = await world("content_approval");
    await h.create(USER.MOD_OPEN);
    const id = Number(h.submissions()[0]?.id);

    const response = await h.send(
      "POST",
      `/moderation/approvals/${id}/reject`,
      {
        body: { reason: "Never mind" },
        user: USER.MOD_OPEN,
      },
    );

    expect(response.status).toBe(200);
    const [row] = await h.memory.db
      .select()
      .from(core_content_submissions)
      .where(eq(core_content_submissions.id, id));
    expect(row).toMatchObject({ status: "rejected" });
  });
});
