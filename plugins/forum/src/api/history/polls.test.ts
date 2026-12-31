import {
  CONTENT_SYSTEM_ACTOR,
  submitContentHistoricalDraft,
} from "@vitnode/api/content/server";
import { core_content_submissions } from "@vitnode/api/database/content-submissions";
import { describe, expect, it } from "vitest";

import {
  forum_poll_ballots,
  forum_poll_options,
  forum_poll_selections,
  forum_polls,
} from "@/database/polls";
import { manifest } from "@/manifest.gen";
import {
  createForumSite,
  DECIDED,
  FORUM,
  OLD,
  REPLIED,
  USER,
} from "@/tests/forum-site";

import {
  HISTORICAL_BALLOTS_MAX,
  type HistoricalBallot,
  type HistoricalBallots,
  insertHistoricalBallots,
} from "./ballots";
import { type HistoricalPoll, insertHistoricalPoll } from "./polls";

const DEADLINE = new Date("2014-07-01T00:00:00.000Z");
const LABELS = ["Saturday", "Sunday", "Monday"];

const setUp = async ({
  forum,
  ...given
}: Partial<HistoricalPoll> & { forum?: number } = {}) => {
  const site = createForumSite();
  const { id: topicId } = await site.importTopic({ forum });
  const wanted: HistoricalPoll = {
    allowVoteChange: false,
    closed: null,
    closesAt: DEADLINE,
    createdAt: OLD,
    maxChoices: 1,
    mode: "single",
    options: LABELS.map(label => ({ label })),
    question: "Which day suits you?",
    results: "after_vote",
    topicId,
    ...given,
  };
  const addPoll = async (values: object = {}) =>
    await site.inTransaction(
      async (c, tx) =>
        await insertHistoricalPoll(c, tx, { ...wanted, ...values }),
    );

  return {
    ...site,
    addPoll,
    /** The poll of the topic, with its votes. */
    addVotes: async (
      ballots: HistoricalBallot[],
      values: Partial<HistoricalBallots> = {},
    ) => {
      const poll = await addPoll();
      if (poll.status === "conflict") throw new Error(poll.reason);

      return await site.inTransaction(
        async (c, tx) =>
          await insertHistoricalBallots(c, tx, {
            ballots,
            pollId: poll.pollId,
            pollVersion: poll.version,
            ...values,
          }),
      );
    },
    path: `/${manifest.id}/forum/topics/${topicId}/poll`,
    pollOptions: async () => {
      const poll = await addPoll();
      if (poll.status === "conflict") throw new Error(poll.reason);

      return poll.optionIds;
    },
    stored: () =>
      [
        forum_polls,
        forum_poll_options,
        forum_poll_ballots,
        forum_poll_selections,
      ].map(site.rows),
    topicId,
    wanted,
  };
};

const vote = (
  userId: number,
  optionIds: number[],
  votedAt = REPLIED,
): HistoricalBallot => ({ optionIds, userId, votedAt });

describe("an old poll", () => {
  it("keeps its dates, and says which choice became which", async () => {
    const site = await setUp();

    const poll = await site.addPoll();

    if (poll.status !== "applied") throw new Error(poll.status);
    expect(poll).toMatchObject({
      maintenance: { itemId: String(site.topicId), work: ["publicReads"] },
      version: 1,
    });
    const options = site.rows(forum_poll_options);
    expect(
      poll.optionIds.map(id => options.find(row => row.id === id)?.label),
    ).toEqual(LABELS);
    expect(site.rows(forum_polls)).toMatchObject([
      { closedAt: null, closesAt: DEADLINE, createdAt: OLD, updatedAt: OLD },
    ]);
    expect([site.events, site.outside]).toEqual([[], []]);
  });

  it("is added once, whatever happened to it since", async () => {
    const site = await setUp({ closesAt: null });
    const first = await site.addPoll();
    if (first.status !== "applied") throw new Error(first.status);
    const { optionIds, pollId } = first;

    await expect(site.addPoll()).resolves.toEqual({
      optionIds,
      pollId,
      status: "unchanged",
      version: 1,
    });
    const closed = await site.request("POST", `${site.path}/close`, {
      as: USER.MODERATOR,
    });
    expect(closed.status).toBe(200);
    await expect(site.addPoll()).resolves.toMatchObject({
      status: "unchanged",
      version: 2,
    });
    // The votes that are still to come belong to the poll of that version.
    await expect(
      site.addVotes([vote(USER.VOTER, [optionIds[0]])]),
    ).resolves.toMatchObject({ status: "applied" });

    const before = site.stored();
    for (const other of [
      { question: "Which month?" },
      { options: LABELS.toReversed().map(label => ({ label })) },
      { allowVoteChange: true },
      { closesAt: DEADLINE },
    ]) {
      await expect(site.addPoll(other)).resolves.toEqual({
        pollId,
        reason: "different_poll",
        status: "conflict",
      });
    }
    expect(site.stored()).toEqual(before);
  });

  it("may stand in a forum that takes no new ones", async () => {
    const site = await setUp({ forum: FORUM.LOUNGE });

    await expect(site.addPoll()).resolves.toMatchObject({ status: "applied" });
  });

  it("of a draft is shown to the moderator who decides about it", async () => {
    const site = await setUp();
    const { id } = await site.importTopic({ state: { createdAt: OLD } });
    await expect(site.addPoll({ topicId: id })).rejects.toMatchObject({
      code: "topic_unpublished",
    });

    await site.inTransaction(async (c, tx) => {
      await submitContentHistoricalDraft(
        c,
        tx,
        { contentTypeId: "forum.topic", itemId: id },
        { submittedAt: OLD },
      );
      await insertHistoricalPoll(c, tx, { ...site.wanted, topicId: id });
    });

    const review = () =>
      site.rows(core_content_submissions)[0].values as Record<string, unknown>;
    expect(review().poll).toContain(LABELS[0]);

    // A later correction of the text doesn't take it away from them.
    const corrected = await site.inTransaction(async (c, tx) => {
      const topics = site.topicsOf(c);
      const revision = await topics.revisions.latest(id, tx);

      return await topics.updateHistorical(
        id,
        { title: "Which weekend?" },
        {
          actor: CONTENT_SYSTEM_ACTOR,
          expectedRevisionId: revision?.id ?? 0,
          tx,
        },
      );
    });
    expect(corrected.status).toBe("applied");
    expect(review()).toMatchObject({
      poll: expect.stringContaining(LABELS[0]),
      title: "Which weekend?",
    });
  });

  const closed = { at: DECIDED, by: null };
  it.each<[string, object, string]>([
    ["with one choice", { options: [{ label: "Yes" }] }, "invalid"],
    [
      "with 11 choices",
      { options: Array.from({ length: 11 }, (_, i) => ({ label: `${i}` })) },
      "invalid",
    ],
    [
      "with equal choices",
      { options: [{ label: "Yes" }, { label: " yes " }] },
      "invalid",
    ],
    ["with a long question", { question: "SECRET".repeat(40) }, "invalid"],
    ["with a NUL", { question: "SECRET\0" }, "invalid"],
    ["with two votes each, but single", { maxChoices: 2 }, "invalid"],
    ["without a word on results", { results: undefined }, "invalid"],
    [
      "with ids of its choices",
      { options: [{ id: 1, label: "Yes" }, { label: "No" }] },
      "not_allowed",
    ],
    ["with an unsupported questions field", { questions: [] }, "not_allowed"],
    ["that names its voters", { votersPublic: true }, "not_allowed"],
    ["older than its topic", { createdAt: new Date(0) }, "date_conflict"],
    ["over before it began", { closesAt: new Date(0) }, "date_conflict"],
    [
      "closed after its deadline",
      { closed: { ...closed, at: new Date("2015-01-01") } },
      "date_conflict",
    ],
    [
      "closed before it began",
      { closed: { ...closed, at: new Date(0) } },
      "date_conflict",
    ],
    [
      "closed by nobody we know",
      { closed: { ...closed, by: 999 } },
      "member_unknown",
    ],
  ])("is never one %s", async (_label, wrong, code) => {
    const site = await setUp();

    const error: unknown = await site
      .addPoll(wrong)
      .catch((reason: unknown) => reason);

    expect(error).toMatchObject({ code });
    expect(String(error)).not.toContain("SECRET");
    expect(site.stored()).toEqual([[], [], [], []]);
  });
});

describe("old votes", () => {
  it("count in a poll that takes no new ones", async () => {
    const site = await setUp();
    const [saturday, sunday] = await site.pollOptions();

    await expect(
      site.addVotes([
        vote(USER.VOTER, [sunday]),
        vote(USER.STARTER, [sunday], DECIDED),
      ]),
    ).resolves.toMatchObject({
      addedUserIds: [USER.VOTER, USER.STARTER],
      keptUserIds: [],
      status: "applied",
    });

    expect(site.rows(forum_poll_ballots)).toMatchObject([
      { createdAt: REPLIED, revision: 1, updatedAt: REPLIED },
      { createdAt: DECIDED, revision: 1, updatedAt: DECIDED },
    ]);
    const live = await site.request("PUT", `${site.path}/vote`, {
      as: USER.MODERATOR,
      body: { expectedRevision: 0, optionIds: [saturday], pollVersion: 1 },
    });
    expect(live.status).toBe(403);
    expect(site.events).toEqual([]);
  });

  it.each([
    ["may be changed when the poll allows it", true, 200],
    ["stay when it doesn't", false, 403],
  ])("%s", async (_label, allowVoteChange, status) => {
    const site = await setUp({ allowVoteChange, closesAt: null });
    const [saturday, sunday] = await site.pollOptions();
    const old = [vote(USER.VOTER, [sunday])];
    await site.addVotes(old);
    const cast = async (as: number, expectedRevision: number) =>
      (
        await site.request("PUT", `${site.path}/vote`, {
          as,
          body: { expectedRevision, optionIds: [saturday], pollVersion: 1 },
        })
      ).status;

    expect(await cast(USER.VOTER, 1)).toBe(status);
    expect(await cast(USER.STARTER, 0)).toBe(200);
    expect(site.events).toEqual(
      Array.from({ length: allowVoteChange ? 2 : 1 }, () => "forum.poll.voted"),
    );

    // Sent again, the import keeps its hands off what people chose since.
    const before = site.stored();
    await expect(
      site.addVotes([...old, vote(USER.STARTER, [sunday])]),
    ).resolves.toEqual({
      keptUserIds: allowVoteChange
        ? [USER.VOTER, USER.STARTER]
        : [USER.STARTER],
      status: "unchanged",
    });
    expect(site.stored()).toEqual(before);
  });

  it.each<[string, string, (options: number[]) => HistoricalBallot[]]>([
    [
      "for a choice of another poll",
      "ballot_unknown_option",
      () => [vote(USER.VOTER, [777])],
    ],
    [
      "for one choice twice",
      "ballot_duplicate",
      ([first]) => [vote(USER.VOTER, [first, first])],
    ],
    ["for nothing", "ballot_size", () => [vote(USER.VOTER, [])]],
    [
      "for more than allowed",
      "ballot_size",
      ([first, second]) => [vote(USER.VOTER, [first, second])],
    ],
    [
      "by one member twice",
      "ballot_repeated",
      ([first, second]) => [
        vote(USER.VOTER, [first]),
        vote(USER.VOTER, [second]),
      ],
    ],
    ["by nobody we know", "member_unknown", ([first]) => [vote(999, [first])]],
    ["by a guest", "invalid", ([first]) => [vote(null as never, [first])]],
    [
      "before the poll began",
      "date_conflict",
      ([first]) => [vote(USER.VOTER, [first], new Date(OLD.getTime() - 1))],
    ],
    [
      "at the deadline",
      "date_conflict",
      ([first]) => [vote(USER.VOTER, [first], DEADLINE)],
    ],
    [
      "in too large a number",
      "invalid",
      ([first]) =>
        Array.from({ length: HISTORICAL_BALLOTS_MAX + 1 }, (_, index) =>
          vote(index + 1, [first]),
        ),
    ],
  ])("are refused %s, and the good ones with them", async (_l, code, wrong) => {
    const site = await setUp();
    const options = await site.pollOptions();
    const good = vote(USER.MODERATOR, [options[0]]);

    await expect(
      site.addVotes([good, ...wrong(options)]),
    ).rejects.toMatchObject({ code });

    expect(site.rows(forum_poll_ballots)).toEqual([]);
  });

  it("count up to the moment a person closed the poll", async () => {
    const site = await setUp({ closed: { at: DECIDED, by: null } });
    const [saturday] = await site.pollOptions();

    await expect(
      site.addVotes([vote(USER.VOTER, [saturday], DECIDED)]),
    ).resolves.toMatchObject({ status: "applied" });
    await expect(
      site.addVotes([
        vote(USER.STARTER, [saturday], new Date(DECIDED.getTime() + 1)),
      ]),
    ).rejects.toMatchObject({ code: "date_conflict" });
  });

  it("wait for the poll they were planned for", async () => {
    const site = await setUp();
    const [saturday] = await site.pollOptions();
    const ballots = [vote(USER.VOTER, [saturday])];

    await expect(
      site.addVotes(ballots, { pollVersion: 2 }),
    ).resolves.toMatchObject({ reason: "poll_changed" });
    await expect(site.addVotes(ballots, { pollId: 99 })).resolves.toMatchObject(
      { reason: "poll_gone" },
    );
    await site.script(async c => {
      await c.get("db").update(forum_polls).set({ heldAt: DECIDED });
    });
    await expect(site.addVotes(ballots)).resolves.toMatchObject({
      reason: "poll_held",
    });
    expect(site.rows(forum_poll_ballots)).toEqual([]);
  });

  it("go away with the poll when the caller's transaction fails", async () => {
    const site = await setUp();

    await expect(
      site.inTransaction(async (c, tx) => {
        const poll = await insertHistoricalPoll(c, tx, site.wanted);
        if (poll.status !== "applied") throw new Error(poll.status);
        await insertHistoricalBallots(c, tx, {
          ballots: [vote(USER.VOTER, [poll.optionIds[0]])],
          pollId: poll.pollId,
          pollVersion: poll.version,
        });
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");

    expect(site.stored()).toEqual([[], [], [], []]);
  });
});

it("keeps historical choices with their own questions and refuses partial ballots", async () => {
  const extra = {
    question: "Which activities?",
    mode: "multiple" as const,
    maxChoices: 2,
    options: [{ label: "Hike" }, { label: "Cycle" }, { label: "Swim" }],
  };
  const site = await setUp({ additionalQuestions: [extra] });
  const ids = await site.pollOptions();
  expect(ids).toHaveLength(6);
  await expect(site.addPoll()).resolves.toMatchObject({ status: "unchanged" });
  await expect(
    site.addPoll({ additionalQuestions: [{ ...extra, question: "Other?" }] }),
  ).resolves.toMatchObject({ status: "conflict" });
  await expect(
    site.addVotes([vote(USER.VOTER, [ids[1]])]),
  ).rejects.toMatchObject({ code: "ballot_size" });
  await expect(
    site.addVotes([vote(USER.VOTER, [ids[1], ids[3], ids[5]])]),
  ).resolves.toMatchObject({ status: "applied" });
  const response = await site.request("GET", site.path, { as: USER.VOTER });
  expect(response.body).toMatchObject({
    poll: {
      options: LABELS.map(label => ({ label })),
      additionalQuestions: [extra],
    },
  });
});

it("keeps historical aggregates private until results are visible and counts each missing vote once", async () => {
  const site = await setUp({
    historicalResults: { voters: 3, votes: [2, 0, 1] },
  });
  await expect(site.addPoll()).resolves.toMatchObject({ status: "applied" });
  await expect(site.addPoll()).resolves.toMatchObject({ status: "unchanged" });
  await expect(
    site.addPoll({ historicalResults: { voters: 2, votes: [1, 0, 1] } }),
  ).resolves.toMatchObject({ status: "conflict" });
  const ids = await site.pollOptions();
  await site.addVotes([vote(USER.VOTER, [ids[1]])]);
  const descriptor = await site.request("GET", site.path, { as: USER.VOTER });
  expect(descriptor.body).toMatchObject({ poll: { locked: true } });
  expect(JSON.stringify(descriptor.body)).not.toContain("historicalResults");
  const response = await site.request("GET", `${site.path}/viewer`, {
    as: USER.VOTER,
  });
  expect(response.body).toMatchObject({
    viewer: {
      results: {
        voters: 4,
        selections: 4,
        options: [{ votes: 2 }, { votes: 1 }, { votes: 1 }],
      },
    },
  });
});

it("refuses anonymous counts that could not come from the supplied poll", async () => {
  const site = await setUp();
  for (const votes of [[1], [1, 1, 1], [3, 0, 0], [1, 0, 0], [1, 1, 0, 0]]) {
    await expect(
      site.addPoll({ historicalResults: { voters: 2, votes } }),
    ).rejects.toMatchObject({ code: "invalid" });
  }
  expect(site.stored()).toEqual([[], [], [], []]);
});

it("only lets a poll moderator reopen an expired poll and rejects stale versions", async () => {
  const site = await setUp();
  await site.addPoll();
  const path = `${site.path}/reopen`;
  const body = { expectedVersion: 1 };
  expect(
    (await site.request("POST", path, { as: USER.VOTER, body })).status,
  ).toBe(403);
  const reopened = await site.request("POST", path, {
    as: USER.MODERATOR,
    body,
  });
  expect(reopened.body).toMatchObject({
    poll: { closesAt: null, closedAt: null, version: 2 },
  });
  expect(
    (await site.request("POST", path, { as: USER.MODERATOR, body })).status,
  ).toBe(409);
});

it("attaches just one poll to a published topic", async () => {
  const site = await setUp();
  const body = {
    expectedVersion: 0,
    poll: {
      question: "Which date?",
      mode: "single",
      maxChoices: 1,
      options: [{ label: "Friday" }, { label: "Saturday" }],
    },
  };
  const submit = async () =>
    await site.request("PATCH", site.path, { as: USER.MODERATOR, body });
  expect((await submit()).status).toBe(200);
  expect((await submit()).status).toBe(409);
  expect(site.rows(forum_polls)).toHaveLength(1);
});

it("requires explicit consent before recording a public ballot", async () => {
  const site = await setUp();
  const added = await site.request("PATCH", site.path, {
    as: USER.MODERATOR,
    body: {
      expectedVersion: 0,
      poll: {
        question: "Which date?",
        mode: "single",
        maxChoices: 1,
        publicVotes: true,
        options: [{ label: "Friday" }, { label: "Saturday" }],
      },
    },
  });
  expect(added.status).toBe(200);
  const optionIds = [site.rows(forum_poll_options)[0].id];
  const body = { expectedRevision: 0, optionIds, pollVersion: 1 };
  const path = site.path + "/vote";
  const refused = await site.request("PUT", path, { as: USER.VOTER, body });
  expect(refused.body).toMatchObject({ code: "public_consent" });
  expect(site.rows(forum_poll_ballots)).toHaveLength(0);
});
