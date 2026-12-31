import { core_audit_logs } from "@vitnode/api/database/audit";
import { core_content_activity } from "@vitnode/api/database/content-activity";
import { expect, it } from "vitest";

import { forum_comments } from "@/database/comments";
import { forum_topic_solutions } from "@/database/solutions";
import { forum_topics } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import { createForumSite, FORUM, USER } from "@/tests/forum-site";

const start = async () => {
  const site = createForumSite();
  const { id } = await site.importTopic();
  const first = await site.importReply(id);
  const child = await site.importReply(id, { parent: first });
  const second = await site.importReply(id);
  const path = `/${manifest.id}/forum/topics/${id}/restructure`;
  const preview = await site.request("GET", path, { as: USER.MODERATOR });
  expect(preview).toMatchObject({
    status: 200,
    body: {
      branches: [
        { id: first, count: 2 },
        { id: second, count: 1 },
      ],
    },
  });
  const split = {
    action: "split",
    title: "A different question",
    introduction: "Discuss this part here.",
    roots: [first],
  };
  const submit = async (body: object, as: number = USER.MODERATOR) =>
    await site.request("POST", path, {
      as,
      body: { expected: preview.body.expected, ...body },
    });
  return { ...site, id, path, first, child, second, split, submit };
};

it("merges replies, preserving IDs and nesting and closing the original with a link", async () => {
  const site = await start();
  const target = await site.importTopic();
  const old = await site.importReply(target.id);
  const merge = { action: "merge", destinationId: target.id };
  expect(await site.submit(merge)).toMatchObject({
    status: 200,
    body: { destinationId: target.id, count: 3 },
  });
  expect(
    site
      .rows(forum_comments)
      .map(({ id, topic, parent }) => [id, topic, parent]),
  ).toEqual([
    [site.first, target.id, null],
    [site.child, target.id, site.first],
    [site.second, target.id, null],
    [old, target.id, null],
  ]);
  expect(site.rows(forum_topics)[0]).toMatchObject({
    closedBy: USER.MODERATOR,
    closedAt: expect.any(Date),
  });
  expect(site.rows(core_content_activity)).toContainEqual(
    expect.objectContaining({
      action: "merged_into",
      data: { topicId: target.id },
    }),
  );
  expect(site.rows(core_audit_logs)).toContainEqual(
    expect.objectContaining({ action: "topic.merged" }),
  );
  expect(site.events).toContain("forum.topic.merged");
  expect((await site.submit(merge)).status).toBe(409);
});

it("splits a whole branch into a published topic and leaves the other branch and original open", async () => {
  const site = await start();
  const { body, status } = await site.submit(site.split);
  expect(status).toBe(200);
  expect(body.count).toBe(2);
  expect(
    site
      .rows(forum_comments)
      .map(({ id, topic, parent }) => [id, topic, parent]),
  ).toEqual([
    [site.first, body.destinationId, null],
    [site.child, body.destinationId, site.first],
    [site.second, site.id, null],
  ]);
  expect(site.rows(forum_topics)[1]).toMatchObject({
    title: site.split.title,
    status: "published",
    forum: FORUM.HELP,
    author: USER.MODERATOR,
  });
  expect(site.events).toContain("forum.topic.split");
  expect(site.rows(core_content_activity)).toContainEqual(
    expect.objectContaining({
      action: "split_from",
      data: { topicId: site.id },
    }),
  );
});

it("denies guests, topic authors and cross-forum transfers", async () => {
  const site = await start();
  expect((await site.request("GET", site.path)).status).toBe(401);
  expect(
    (await site.request("GET", site.path, { as: USER.STARTER })).status,
  ).toBe(403);
  expect((await site.submit(site.split, USER.STARTER)).status).toBe(403);
  const target = await site.importTopic({ forum: FORUM.LOUNGE });
  expect(
    (await site.submit({ action: "merge", destinationId: target.id })).status,
  ).toBe(404);
  expect(site.rows(forum_comments).every(row => row.topic === site.id)).toBe(
    true,
  );
});

it("rolls a new topic back if the subtree changed, is not a root, or contains a solution", async () => {
  const site = await start();
  expect(
    (await site.submit({ ...site.split, roots: [site.child] })).status,
  ).toBe(409);
  expect(
    (await site.submit({ ...site.split, roots: [site.first, site.first] }))
      .status,
  ).toBe(409);
  await site.inTransaction(async (_c, tx) => {
    await tx
      .insert(forum_topic_solutions)
      .values({ topicId: site.id, commentId: site.child });
  });
  expect((await site.submit(site.split)).status).toBe(409);
  await site.inTransaction(async (_c, tx) => {
    await tx.delete(forum_topic_solutions);
  });
  await site.importReply(site.id);
  expect((await site.submit(site.split)).status).toBe(409);
  expect(site.rows(forum_topics)).toHaveLength(1);
  expect(site.rows(forum_comments).every(row => row.topic === site.id)).toBe(
    true,
  );
  expect(site.events).not.toContain("forum.topic.split");
});
