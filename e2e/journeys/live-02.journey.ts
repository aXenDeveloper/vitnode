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
import { FORUM } from "../fixtures/site.ts";

const TITLE = "Where do gulls sleep?";

journey("LIVE-02", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  const forum = await createForum(admin, "Harbour talk");
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  const topic = await createTopic(noah, {
    forum,
    text: "Asking for a friend at the pier.",
    title: TITLE,
  });
  await mia.api.send(
    "PUT",
    `${FORUM}/content/topics/${String(topic.id)}/follow`,
    { delivery: { email: "immediate", inApp: true } },
  );
  const follower = await visitor("member A", { as: mia });
  const emails = async () =>
    (await site.mailbox(mia.email)).filter(({ subject }) =>
      subject.includes(TITLE),
    ).length;

  await step("member A has a live connection", async () => {
    const connected = follower.waitForEvent("websocket");
    await follower.goto("/blog");
    await connected;
    await expect(bellOf(follower, 0)).toBeVisible();
  });

  await step("a reply arrives while the connection is down", async () => {
    // Offline first, so the browser can't be back before the reply is there.
    await follower.context().setOffline(true);
    // Emails about earlier events, so the refusal meets the reply's email.
    await site.tick("process-queue");
    await site.restart();
    await site.refuseMail(1);
    await createComment(noah, { text: "On the breakwater.", topic: topic.id });
    await expect.poll(async () => unreadOf(mia)).toBe(1);
    await expect(bellOf(follower, 0)).toBeVisible();
  });

  await step("reconnecting catches up without a reload", async () => {
    await follower.context().setOffline(false);
    // The client backs off up to 30 seconds between attempts.
    await expect(bellOf(follower, 1)).toBeVisible({ timeout: 40_000 });
  });

  await step("a refused email is sent once by the retry", async () => {
    await site.tick("process-queue");
    await expect
      .poll(
        async () =>
          site.sql(
            `select status, attempts from core_notification_deliveries where channel = 'email' and "userId" = ${String(mia.id)}`,
          ),
        { message: "the relay refused the first attempt" },
      )
      .toEqual([["pending", "1"]]);
    expect(await emails()).toBe(0);
    // The retry waits for its back-off: move that moment here.
    await site.sql(
      "update core_notification_deliveries set \"availableAt\" = now() - interval '1 second' where status = 'pending' returning id",
    );
    await site.sql(
      "update core_queue set \"availableAt\" = now() - interval '1 second' where status = 'pending' returning id",
    );
    await site.tick("process-queue");
    await expect.poll(emails).toBe(1);
  });

  await step("a delivery that runs twice changes nothing", async () => {
    // What a worker leaves behind that stopped before it reported success: a
    // job still reserved after its lease, and work it already did. The API
    // writes and compares that moment in milliseconds.
    const [[job]] = await site.sql(
      `update core_queue set status = 'processing', "completedAt" = null, "reservedAt" = date_trunc('milliseconds', now() - interval '1 hour') where id = (select max(id) from core_queue where name = 'notifications-fanout') returning id`,
    );
    await site.sql(
      `update core_notification_events set status = 'processing', "recipientCursor" = 0 where id = (select (payload->>'eventId')::int from core_queue where id = ${job}) returning id`,
    );
    await site.tick("process-queue");
    expect(
      await site.sql(
        `select q.status, q.attempts, e.status from core_queue q join core_notification_events e on e.id = (q.payload->>'eventId')::int where q.id = ${job}`,
      ),
      "the job ran a second time",
    ).toEqual([["completed", "2", "completed"]]);
    await site.tick("process-queue");
  });

  await step("member A has one notification and one email", async () => {
    const items = await repliesOf(mia);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ eventCount: 1, unread: true });
    expect(await unreadOf(mia)).toBe(1);
    expect(await emails()).toBe(1);
    await expect(bellOf(follower, 1)).toBeVisible();
    await follower.reload();
    await bellOf(follower, 1).click();
    await expect(
      inboxOf(follower).getByRole("link", { name: /^Noah Neighbour/ }),
    ).toHaveCount(1);
  });
});
