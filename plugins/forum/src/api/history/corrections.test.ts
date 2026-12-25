import {
  CONTENT_SYSTEM_ACTOR,
  incrementContentViews,
  insertHistoricalViews,
} from "@vitnode/api/content/server";
import { core_content_revisions } from "@vitnode/api/database/content";
import { core_reactions } from "@vitnode/api/database/reactions";
import { insertHistoricalReactions } from "@vitnode/api/lib/reactions/historical";
import { insertImportedContentFollow } from "@vitnode/api/models/follow/import-follow";
import { expect, it } from "vitest";

import { manifest } from "@/manifest.gen";
import {
  createForumSite,
  DECIDED,
  type ForumSite,
  OLD,
  paragraph,
  REPLIED,
  USER,
} from "@/tests/forum-site";

import { insertHistoricalBallots } from "./ballots";
import { insertHistoricalPin } from "./pins";
import { insertHistoricalPoll } from "./polls";
import { insertHistoricalSolution } from "./solutions";

const contentTypeId = "forum.topic";

/**
 * Everything else an import and the app add to a topic without editing it. A
 * revision by any of these would shut the import out of its own topic for good.
 */
const ADDITIONS: [string, (site: ForumSite, topicId: number) => unknown][] = [
  [
    "a pin",
    async (site, topicId) =>
      await site.inTransaction(
        async (c, tx) =>
          await insertHistoricalPin(c, tx, { at: DECIDED, by: null, topicId }),
      ),
  ],
  [
    "an accepted answer",
    async (site, topicId) => {
      const commentId = await site.importReply(topicId);

      return await site.inTransaction(
        async (c, tx) =>
          await insertHistoricalSolution(c, tx, {
            at: DECIDED,
            by: null,
            commentId,
            topicId,
          }),
      );
    },
  ],
  [
    "a poll with a vote",
    async (site, topicId) =>
      await site.inTransaction(async (c, tx) => {
        const poll = await insertHistoricalPoll(c, tx, {
          allowVoteChange: false,
          closed: null,
          closesAt: null,
          createdAt: OLD,
          maxChoices: 1,
          mode: "single",
          options: [{ label: "Yes" }, { label: "No" }],
          question: "Again?",
          results: "always",
          topicId,
        });
        if (poll.status !== "applied") throw new Error(poll.status);

        return await insertHistoricalBallots(c, tx, {
          ballots: [
            {
              optionIds: [poll.optionIds[0]],
              userId: USER.VOTER,
              votedAt: REPLIED,
            },
          ],
          pollId: poll.pollId,
          pollVersion: poll.version,
        });
      }),
  ],
  [
    "a reaction",
    async (site, topicId) =>
      await site.inTransaction(async (c, tx) => {
        await tx.insert(core_reactions).values({
          code: "like",
          icon: "emoji:x",
          kind: "emoji",
          points: 1,
        } as never);
        const { results } = await insertHistoricalReactions(c, tx, {
          reactions: [
            {
              createdAt: REPLIED,
              reaction: "like",
              targetId: String(topicId),
              userId: USER.VOTER,
            },
          ],
          target: { pluginId: manifest.id, type: contentTypeId },
        });
        expect(results).toEqual([{ status: "inserted" }]);
      }),
  ],
  [
    "old and new views",
    async (site, topicId) =>
      await site.inTransaction(async (c, tx) => {
        await insertHistoricalViews(c, tx, {
          claim: async () => await Promise.resolve(true),
          contentTypeId,
          itemId: topicId,
          views: 900,
        });
        await incrementContentViews(tx, { contentTypeId, itemId: topicId });
      }),
  ],
  [
    "a follow",
    async (site, topicId) =>
      await site.inTransaction(
        async (c, tx) =>
          await insertImportedContentFollow(c, tx, {
            anonymous: true,
            contentTypeId,
            delivery: { email: "none", inApp: false },
            followedAt: REPLIED,
            itemId: topicId,
            mapping: "new",
            userId: USER.VOTER,
          }),
      ),
  ],
  [
    "a moderator who closes it",
    async (site, topicId) => {
      const { status } = await site.request(
        "POST",
        `/${manifest.id}/content/topics/${topicId}/close`,
        { as: USER.MODERATOR },
      );
      expect(status).toBe(200);
    },
  ],
];

const correct = async (
  site: ForumSite,
  { id, revisionId }: { id: number; revisionId: number },
) =>
  await site.inTransaction(
    async (c, tx) =>
      await site
        .topicsOf(c)
        .updateHistorical(
          id,
          { body: paragraph("With its link") },
          { actor: CONTENT_SYSTEM_ACTOR, expectedRevisionId: revisionId, tx },
        ),
  );

it.each(ADDITIONS)(
  "a topic can still be corrected after %s",
  async (_l, add) => {
    const site = createForumSite();
    const topic = await site.importTopic();
    const revisionsOf = () =>
      site
        .rows(core_content_revisions)
        .filter(({ itemId }) => itemId === String(topic.id)).length;
    await add(site, topic.id);
    expect(revisionsOf()).toBe(1);

    await expect(correct(site, topic)).resolves.toMatchObject({
      status: "applied",
      version: 2,
    });
  },
);

it("a topic can't be corrected once a member has edited it", async () => {
  const site = createForumSite();
  const topic = await site.importTopic();
  const { status } = await site.request(
    "PATCH",
    `/${manifest.id}/content/topics/${topic.id}`,
    {
      as: USER.STARTER,
      body: { expectedVersion: 1, values: { title: "In my own words" } },
    },
  );
  expect(status).toBe(200);

  await expect(correct(site, topic)).resolves.toMatchObject({
    reason: "revision_changed",
    status: "conflict",
  });
});
