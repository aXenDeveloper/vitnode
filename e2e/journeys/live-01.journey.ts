import {
  createComment,
  createForum,
  createTopic,
} from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import {
  bellOf,
  inboxOf,
  repliesOf,
  unreadOf,
} from "../fixtures/notifications.ts";
import { commentsOf, signIn } from "../fixtures/pages.ts";
import { CORE } from "../fixtures/site.ts";

const TITLE = "Where do gulls sleep?";
const TOPIC = "/forum/topics/1-where-do-gulls-sleep";
const REPLY = "On the breakwater, one eye open.";

journey("LIVE-01", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  const forum = await createForum(admin, "Harbour talk");
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  const topic = await createTopic(noah, {
    forum,
    text: "Asking for a friend at the pier.",
    title: TITLE,
  });
  const follower = await visitor("member A", { as: mia });
  const author = await visitor("member B", { as: noah });
  const second = await visitor("member A, second browser");

  await step("member A is signed in on two devices", async () => {
    await signIn(second, mia);
    // The new device is worth an alert of its own. It is not what this is about.
    await expect(bellOf(second, 1)).toBeVisible();
    await mia.api.send("POST", `${CORE}/notifications/read-all`);
    await expect(bellOf(second, 0)).toBeVisible();
  });

  await step("member A follows the topic and goes elsewhere", async () => {
    await follower.goto(TOPIC);
    await follower
      .getByRole("main")
      .getByRole("button", { exact: true, name: "Follow" })
      .click();
    await expect(
      follower
        .getByRole("main")
        .getByRole("button", { exact: true, name: "Following" }),
    ).toBeVisible();
    const connected = follower.waitForEvent("websocket");
    await follower.goto("/blog");
    await connected;
    await expect(bellOf(follower, 0)).toBeVisible();
  });

  await step("member B replies", async () => {
    await author.goto(TOPIC);
    const comments = commentsOf(author);
    await comments.getByRole("button", { name: "Write a comment…" }).click();
    await comments.getByRole("textbox", { name: "Your comment" }).fill(REPLY);
    await comments.getByRole("button", { name: "Post comment" }).click();
    await expect(
      comments.getByRole("listitem").filter({ hasText: REPLY }),
    ).toHaveCount(1);
  });

  await step("member A is told without a reload", async () => {
    await expect(bellOf(follower, 1)).toBeVisible();
    // Only the live connection brings a toast. The count alone could be the
    // poll that stands in for it.
    await expect(
      follower
        .getByRole("region", { name: /^Notifications/ })
        .getByRole("button", { name: /^Noah Neighbour/ }),
    ).toContainText(TITLE);
    await expect(follower).toHaveURL(/\/blog$/);
    // Whoever wrote the reply isn't told about it.
    expect(await unreadOf(noah)).toBe(0);
  });

  await step("opening the inbox leaves it unread", async () => {
    await bellOf(follower, 1).click();
    await expect(
      inboxOf(follower).getByRole("link", { name: /^Noah Neighbour/ }),
    ).toHaveCount(1);
    await follower.reload();
    await expect(bellOf(follower, 1)).toBeVisible();
    expect(await unreadOf(mia)).toBe(1);
  });

  await step("clicking it opens the reply and marks it read", async () => {
    await bellOf(follower, 1).click();
    await inboxOf(follower)
      .getByRole("link", { name: /^Noah Neighbour/ })
      .click();
    await expect(
      commentsOf(follower).getByRole("listitem").filter({ hasText: REPLY }),
    ).toBeVisible();
    await expect(follower).toHaveURL(/\/forum\/topics\/1-/);
    await expect(bellOf(follower, 0)).toBeVisible();
  });

  await step("it stays read after a reload and elsewhere", async () => {
    await follower.reload();
    await expect(bellOf(follower, 0)).toBeVisible();
    await expect(bellOf(second, 0)).toBeVisible();
    await bellOf(second, 0).click();
    await inboxOf(second).getByRole("tab", { name: "All" }).click();
    await expect(
      inboxOf(second).getByRole("link", { name: /^Noah Neighbour/ }),
    ).toHaveCount(1);
    expect(await unreadOf(mia)).toBe(0);
  });

  await step("the next reply is read with the whole inbox", async () => {
    await createComment(noah, { text: "Two gulls, then.", topic: topic.id });
    await expect(bellOf(follower, 1)).toBeVisible();
    await bellOf(follower, 1).click();
    await inboxOf(follower)
      .getByRole("button", { name: "Mark all as read" })
      .click();
    await follower
      .getByRole("alertdialog", { name: "Mark 1 notification as read?" })
      .getByRole("button", { name: "Mark all as read" })
      .click();
    await expect(bellOf(follower, 0)).toBeVisible();
    await follower.reload();
    await expect(bellOf(follower, 0)).toBeVisible();
  });

  await step("nothing more arrives after unfollowing", async () => {
    await follower
      .getByRole("main")
      .getByRole("button", { exact: true, name: "Following" })
      .click();
    await expect(
      follower
        .getByRole("main")
        .getByRole("button", { exact: true, name: "Follow" }),
    ).toBeVisible();
    const before = await repliesOf(mia);
    await createComment(noah, { text: "Three gulls!", topic: topic.id });
    // The delivery ran and had nobody to tell.
    await expect
      .poll(async () =>
        site.sql(
          'select status, cardinality("recipientIds") from core_notification_events order by id desc limit 1',
        ),
      )
      .toEqual([["completed", "0"]]);
    expect(await repliesOf(mia)).toEqual(before);
    expect(await unreadOf(mia)).toBe(0);
  });
});
