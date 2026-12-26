import { eq } from "drizzle-orm";
import { expect, it } from "vitest";

import { forum_comments } from "@/database/comments";
import { forum_staff_replies } from "@/database/staff-replies";
import { createForumSite, USER } from "@/tests/forum-site";

it("requires a scoped moderator and never signs another author's revision", async () => {
  const site = createForumSite();
  const topic = await site.importTopic();
  const comment = await site.importReply(topic.id);
  const path = `/@vitnode/forum/forum/topics/${topic.id}/staff-replies/${comment}`;
  const mark = async (as?: number, marked = true) =>
    site.request("PUT", path, { as, body: { marked } });
  expect((await mark()).status).toBe(401);
  expect((await mark(USER.ANSWERER)).status).toBe(403);
  expect((await mark(USER.MODERATOR)).status).toBe(403);
  expect(site.rows(forum_staff_replies)).toHaveLength(0);
  const reply = site.rows(forum_comments).find(row => row.id === comment);
  if (!reply) throw new Error("Missing test comment");
  await site.inTransaction(async (_, tx) => {
    await tx
      .update(forum_comments)
      .set({ author: USER.MODERATOR })
      .where(eq(forum_comments.id, comment));
  });
  expect((await mark(USER.MODERATOR)).status).toBe(200);
  expect(site.rows(forum_staff_replies)).toMatchObject([
    {
      authorId: USER.MODERATOR,
      topicId: topic.id,
      commentId: comment,
      version: reply.version,
    },
  ]);
  expect((await mark(USER.STARTER, false)).status).toBe(403);
  expect((await mark(USER.MODERATOR, false)).status).toBe(200);
  expect(site.rows(forum_staff_replies)).toHaveLength(0);
});
