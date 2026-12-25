import type { Page } from "@playwright/test";

import { createComment, createTopic } from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { bellOf, inboxOf } from "../fixtures/notifications.ts";
import { commentsOf, openUntilVisible } from "../fixtures/pages.ts";
import { commentWith } from "../fixtures/replies.ts";
import { CORE, FORUM } from "../fixtures/site.ts";

const TITLE = "Which lamp for the pier?";
const TOPIC = "/forum/topics/2-which-lamp-for-the-pier";

const pollOf = (page: Page) =>
  page.getByRole("region", { name: "Poll Which metal lasts?" });

/** The answer, summed up under the topic's own text. */
const answerOf = (page: Page) =>
  page.getByRole("region", { name: "Answered by Noah Neighbour" });

/** Opens the topic until it shows no answer: one old copy may come first. */
const openUntilUnanswered = async (page: Page): Promise<void> => {
  await expect(async () => {
    await page.goto(TOPIC);
    await expect(commentWith(page, "Take steel, but paint it.")).toHaveCount(1);
    await expect(answerOf(page)).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
};

/** A topic in the forum's list. */
const listed = (page: Page, title: string) =>
  page.getByRole("main").getByRole("link", { exact: true, name: title });

journey("FOR-03", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  const { id: forum } = await admin.send<{ id: number }>(
    "POST",
    `${FORUM}/admin/content/forum_forums`,
    { metadata: { solutions: "enabled" }, name: "Harbour talk" },
  );
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  // Never answered, so each of the two filters always has something to show
  // or to leave out.
  await createTopic(noah, {
    forum,
    text: "Asking for a friend.",
    title: "Where do gulls sleep?",
  });
  const author = await visitor("member A", { as: mia });
  const voter = await visitor("member B", { as: noah });

  await step("member A asks with a poll", async () => {
    await author.goto(`/forum/create/topic?forum=${String(forum)}`);
    await author.getByRole("textbox", { name: "Title" }).fill(TITLE);
    await author
      .getByRole("textbox", { name: "Message" })
      .fill("Mine rusts away every winter.");
    await author.getByRole("button", { name: "Add poll" }).click();
    await author
      .getByRole("textbox", { name: "Question" })
      .fill("Which metal lasts?");
    await author.getByRole("textbox", { name: "Choice 1" }).fill("Brass");
    await author.getByRole("textbox", { name: "Choice 2" }).fill("Steel");
    await author.getByRole("button", { name: "Post topic" }).click();
    await expect(author).toHaveURL(new RegExp(`${TOPIC}$`));
    await expect(pollOf(author)).toBeVisible();
  });

  await step("member B votes once and sees the result", async () => {
    await voter.goto(TOPIC);
    const poll = pollOf(voter);
    await expect(
      poll.getByText("Results appear after you vote."),
    ).toBeVisible();
    await expect(poll.getByRole("group", { name: "Results" })).toHaveCount(0);
    await poll.getByRole("radio", { name: "Steel" }).check();
    await poll.getByRole("button", { exact: true, name: "Vote" }).click();
    await expect(poll.getByText("Vote saved")).toBeVisible();
    await voter.reload();
    // As read aloud: the counters keep all their rolling digits in the text.
    await expect(poll).toMatchAriaSnapshot(`
      - region "Poll Which metal lasts?":
        - text: 1 voter
        - group "Results": Brass 0 votes 0% Steel Your choice 1 vote 100%
    `);
    await expect(poll.getByRole("radio")).toHaveCount(0);
  });

  await step("a vote is final and its result is not told early", async () => {
    const { poll, viewer } = await noah.api.send<{
      poll: { options: { id: number }[]; version: number };
      viewer: { ballot: { revision: number }; voteBlock: null | string };
    }>("GET", `${FORUM}/forum/topics/2/poll/viewer`);
    expect(viewer.voteBlock).toBe("already_voted");
    expect(
      await noah.api.status("PUT", `${FORUM}/forum/topics/2/poll/vote`, {
        expectedRevision: viewer.ballot.revision,
        optionIds: [poll.options[0]?.id],
        pollVersion: poll.version,
      }),
    ).toBe(403);
    const early = await mia.api.send<{ viewer: { results: unknown } }>(
      "GET",
      `${FORUM}/forum/topics/2/poll/viewer`,
    );
    expect(early.viewer.results).toBeNull();
    await author.reload();
    await expect(
      pollOf(author).getByText("Results appear after you vote."),
    ).toBeVisible();
  });

  const reply = await createComment(noah, {
    text: "Take steel, but paint it.",
    topic: 2,
  });
  await createComment(noah, { text: "Or stay at home.", topic: 2 });

  await step("member A marks a reply as the answer", async () => {
    await openUntilVisible(author, TOPIC, page =>
      commentWith(page, "Take steel, but paint it.").getByRole("button", {
        name: "Mark as answer",
      }),
    );
    await commentWith(author, "Take steel, but paint it.")
      .getByRole("button", { name: "Mark as answer" })
      .click();
    await expect(
      author.getByText("Reply marked as the answer", { exact: true }),
    ).toBeVisible();
    await openUntilVisible(voter, TOPIC, answerOf);
    await expect(answerOf(voter)).toContainText("Take steel, but paint it.");
    await expect(
      commentWith(voter, "Take steel, but paint it.").getByText("Answer", {
        exact: true,
      }),
    ).toBeVisible();
  });

  await step("only member A may choose", async () => {
    await expect(
      commentsOf(voter).getByRole("button", { name: /as answer$/ }),
    ).toHaveCount(0);
    expect(
      await noah.api.status("PUT", `${FORUM}/forum/topics/2/solution`, {
        commentId: reply.id,
        expectedVersion: 1,
      }),
    ).toBe(403);
  });

  await step("member B is told and the topic counts as solved", async () => {
    await expect(bellOf(voter, 1)).toBeVisible();
    await bellOf(voter, 1).click();
    await inboxOf(voter)
      .getByRole("link", { name: /^Mia Member marked your reply in/ })
      .click();
    await expect(voter).toHaveURL(new RegExp(`${TOPIC}#comment-`));
    await openUntilVisible(voter, "/forum/harbour-talk?solution=solved", page =>
      listed(page, TITLE),
    );
    await expect(listed(voter, "Where do gulls sleep?")).toHaveCount(0);
  });

  await step("cleared, the topic is unsolved again", async () => {
    await commentsOf(author)
      .getByRole("button", { name: "Unmark as answer" })
      .click();
    await expect(
      author.getByText("Reply unmarked as the answer", { exact: true }),
    ).toBeVisible();
    await openUntilUnanswered(author);
    // Both replies stay, and either can be chosen again.
    await expect(
      commentsOf(author).getByRole("button", { name: "Mark as answer" }),
    ).toHaveCount(2);
    await openUntilUnanswered(voter);

    await openUntilVisible(
      voter,
      "/forum/harbour-talk?solution=unsolved",
      page => listed(page, TITLE),
    );
    await openUntilVisible(voter, "/forum/harbour-talk?solution=solved", page =>
      page.getByRole("main").getByText("No solved topics yet"),
    );
    await expect(listed(voter, TITLE)).toHaveCount(0);
    // The notice of an answer that no longer is one goes with it.
    await expect(bellOf(voter, 0)).toBeVisible();
    const { items } = await noah.api.send<{ items: unknown[] }>(
      "GET",
      `${CORE}/notifications?type=forum.comment_solution`,
    );
    expect(items).toEqual([]);
  });
});
