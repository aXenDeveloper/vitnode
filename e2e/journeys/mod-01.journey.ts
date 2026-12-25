import {
  createComment,
  createForum,
  createTopic,
  grantModerator,
} from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import {
  accountMenu,
  commentsOf,
  openUntilVisible,
} from "../fixtures/pages.ts";
import { CORE } from "../fixtures/site.ts";

const TOPIC = "/forum/topics/1-where-do-gulls-sleep";
const ADVERT = "Buy my cheap boats now.";
const DETAILS = "The same advert as last week.";

const HANDLES_COMMENT_REPORTS = [
  "can_view_reports",
  "can_manage_reports",
  "can_view_hidden",
  "can_hide",
].map(permission => ({
  module: "comment",
  permission,
  plugin: "@vitnode/forum",
}));

journey("MOD-01", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  const forum = await createForum(admin, "Harbour talk");
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  const olga = await site.register("Olga Officer");
  const otto = await site.register("Otto Officer");
  await grantModerator(admin, olga, HANDLES_COMMENT_REPORTS);
  await grantModerator(admin, otto, HANDLES_COMMENT_REPORTS);
  const topic = await createTopic(mia, {
    forum,
    text: "Asking for a friend at the pier.",
    title: "Where do gulls sleep?",
  });
  await createComment(noah, { text: ADVERT, topic: topic.id });

  const member = await visitor("member A", { as: mia });
  const moderator = await visitor("moderator", { as: olga });
  const guest = await site.guest();
  /** What the server sends before any script runs. */
  const publicHtml = async () => (await guest.context.get(TOPIC)).text();
  const details = moderator
    .getByRole("main")
    .getByRole("region", { name: "Details" });
  const act = async (action: string) => {
    await moderator
      .getByRole("main")
      .getByRole("button", { exact: true, name: "Actions" })
      .click();
    await moderator.getByRole("menuitem", { name: action }).click();
    await moderator
      .getByRole("alertdialog")
      .getByRole("button", { name: action })
      .click();
  };

  await step("member A reports the reply", async () => {
    await member.goto(TOPIC);
    await commentsOf(member)
      .getByRole("button", { name: /^More actions .* Noah Neighbour$/ })
      .click();
    await member.getByRole("menuitem", { name: "Report" }).click();
    const dialog = member.getByRole("dialog");
    await dialog.getByRole("radio", { name: /^Spam/ }).click();
    await dialog
      .getByRole("textbox", { name: "Anything to add?" })
      .fill(DETAILS);
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog).toHaveAccessibleName("Report sent");
    await dialog.getByRole("button", { name: "Done" }).click();
    // A report alone changes nothing for readers.
    expect(await publicHtml()).toContain(ADVERT);
  });

  await step("the queue is refused to members", async () => {
    for (const { api } of [mia, noah]) {
      expect(await api.status("GET", `${CORE}/moderation/reports`)).toBe(403);
      expect(await api.status("GET", `${CORE}/moderation/reports/1`)).toBe(403);
    }
  });

  await step("the moderator takes the report from the queue", async () => {
    await moderator.goto("/");
    await accountMenu(moderator, olga.name).click();
    await moderator.getByRole("menuitem", { name: "ModCP" }).click();
    await moderator
      .getByRole("region", { name: /^New/ })
      .getByRole("link", { name: /^Report #1/ })
      .click();
    const preview = moderator.getByRole("complementary", { name: "Report #1" });
    await expect(preview).toContainText(DETAILS);
    await preview.getByRole("button", { name: "Assign to me" }).click();
    await expect(
      moderator
        .getByRole("region", { name: /^In progress/ })
        .getByRole("link", { name: /^Report #1/ }),
    ).toBeVisible();
  });

  await step("another moderator can't take it too", async () => {
    const { assignee, report } = await otto.api.send<{
      assignee: null | { name: string };
      report: { version: number };
    }>("GET", `${CORE}/moderation/reports/1`);
    expect(assignee?.name).toBe(olga.name);
    expect(
      await otto.api.status("POST", `${CORE}/moderation/reports/1/claim`, {
        expectedVersion: report.version,
      }),
    ).toBe(409);
  });

  await step("the moderator hides the reply from the report", async () => {
    await moderator.goto("/modcp/reports/1");
    await expect(
      moderator.getByRole("region", { name: "Snapshot" }),
    ).toContainText(ADVERT);
    await expect(details).toContainText("Visible");
    await act("Hide content");
    await expect(details).toContainText("Hidden");
  });

  await step("members and guests no longer see it", async () => {
    // Public pages are cached, but hiding never waits for the next copy.
    const html = await publicHtml();
    expect(html).toContain("Asking for a friend at the pier.");
    expect(html).not.toContain(ADVERT);
    await member.reload();
    await expect(
      member.getByRole("article", { name: "Where do gulls sleep?" }),
    ).toBeVisible();
    await expect(
      commentsOf(member).getByRole("button", { name: "Write a comment…" }),
    ).toBeVisible();
    await expect(member.getByText(ADVERT)).toHaveCount(0);
  });

  await step("restoring it brings it back", async () => {
    await act("Restore content");
    await expect(details).toContainText("Visible");
    await openUntilVisible(member, TOPIC, page =>
      commentsOf(page).getByRole("listitem").filter({ hasText: ADVERT }),
    );
    await expect.poll(publicHtml).toContain(ADVERT);
  });

  await step("the report is closed and leaves the open queue", async () => {
    await moderator
      .getByRole("main")
      .getByRole("button", { exact: true, name: "In progress" })
      .click();
    await moderator.getByRole("menuitem", { name: /^Close report/ }).click();
    const dialog = moderator.getByRole("dialog", { name: "Close report #1" });
    await dialog.getByRole("radio", { name: "Action taken" }).click();
    await dialog.getByRole("button", { name: "Close report" }).click();
    await expect(dialog).toBeHidden();

    await moderator.goto("/modcp/reports");
    await expect(
      moderator
        .getByRole("region", { name: /^Done/ })
        .getByRole("link", { name: /^Report #1/ }),
    ).toBeVisible();
    await expect(
      moderator.getByRole("region", { name: /^In progress/ }),
    ).toContainText("No reports");
    expect(
      await site.sql(
        'select type from core_moderation_report_events where "reportId" = 1 order by id',
      ),
    ).toEqual(
      [
        "created",
        "assigned",
        "status_changed",
        "action",
        "action",
        "resolved",
      ].map(type => [type]),
    );
  });
});
