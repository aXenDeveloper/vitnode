import {
  createForum,
  grantModerator,
  textDocument,
} from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { accountMenu, openUntilVisible, signIn } from "../fixtures/pages.ts";
import { CORE, FORUM } from "../fixtures/site.ts";

const TITLE = "Free paint for old hulls";
const TOPIC = "/forum/topics/1-free-paint-for-old-hulls";
const STAFF_REASON = "Third advert this week, see the harbour log.";

journey("MOD-02", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const admin = await site.staff(ada);
  const forum = await createForum(admin, "Harbour talk");
  await admin.send(
    "PUT",
    `${FORUM}/admin/content/forum_forums/${String(forum)}/policies`,
    { overrides: { "forum.topic": { publish: "approve" } } },
  );
  const mia = await site.register("Mia Member");
  const olga = await site.register("Olga Officer");
  await grantModerator(admin, olga, [
    {
      module: "topic",
      permission: "can_approve",
      plugin: "@vitnode/forum",
      scope: "forum.forums",
    },
    ...["can_view", "can_view_sanctions", "can_manage_sanctions"].map(
      permission => ({
        module: "warnings",
        permission,
        plugin: "@vitnode/core",
      }),
    ),
  ]);

  const member = await visitor("member", { as: mia });
  const moderator = await visitor("moderator", { as: olga });
  const guest = await site.guest();
  const guestStatus = async () => (await guest.context.get(TOPIC)).status();
  const comment = async () =>
    mia.api.status("POST", `${FORUM}/content/comments`, {
      values: {
        body: textDocument("Still here?"),
        parent: null,
        topic: 1,
      },
    });

  await step("a new topic waits for a moderator", async () => {
    await member.goto("/forum/harbour-talk");
    await member
      .getByRole("main")
      .getByRole("link", { name: "New topic" })
      .first()
      .click();
    await member.getByRole("textbox", { name: "Title" }).fill(TITLE);
    await member
      .getByRole("textbox", { name: "Message" })
      .fill("Bring your own brushes.");
    await member.getByRole("button", { name: "Post topic" }).click();
    await expect(member.getByRole("main")).toContainText(
      "Waiting for a moderator",
    );
    expect(await guestStatus()).toBe(404);
    expect(await mia.api.status("GET", `${CORE}/moderation/approvals`)).toBe(
      403,
    );
  });

  await step("the moderator approves it", async () => {
    await moderator.goto("/modcp/approvals");
    await moderator
      .getByRole("list", { name: "Pending" })
      .getByRole("link", { name: new RegExp(TITLE) })
      .click();
    await expect(
      moderator.getByRole("region", { name: "Proposed content" }),
    ).toContainText("Bring your own brushes.");
    await moderator.getByRole("button", { name: "Approve submission" }).click();
    await expect(moderator.getByText("Submission approved")).toBeVisible();
    await moderator.reload();
    await expect(
      moderator.getByRole("heading", { name: "No submissions to review" }),
    ).toBeVisible();
  });

  await step("everybody can read the approved topic", async () => {
    await expect.poll(guestStatus).toBe(200);
    await openUntilVisible(member, TOPIC, page =>
      page.getByRole("article", { name: TITLE }),
    );
  });

  await step("the moderator stops the member from posting", async () => {
    await moderator.goto("/modcp/warnings");
    await moderator
      .getByRole("main")
      .getByRole("button", { name: "Member" })
      .click();
    await moderator.getByRole("dialog").getByRole("combobox").fill("Mia");
    await moderator.getByRole("option", { name: /^Mia Member/ }).click();
    await moderator.getByRole("button", { name: "Restrict member" }).click();
    const dialog = moderator.getByRole("dialog", {
      name: "Restrict Mia Member",
    });
    await dialog.getByRole("radio", { name: "Posting restriction" }).check();
    await dialog
      .getByRole("textbox", { name: "Ends" })
      .fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
    await dialog.getByRole("textbox", { name: "Reason" }).fill(STAFF_REASON);
    await dialog.getByRole("button", { name: "Stop posting" }).click();
    await expect(moderator.getByText("Posting stopped")).toBeVisible();
  });

  await step("the member can read but not post, and learns why", async () => {
    expect(await comment()).toBe(403);
    await member.goto("/settings");
    await member
      .getByRole("main")
      .getByRole("link", { name: "Account status" })
      .click();
    const main = member.getByRole("main");
    await expect(main).toContainText("You can’t post right now");
    await expect(main).toContainText("Ends");
    // The reason is for staff.
    await expect(main).not.toContainText(STAFF_REASON);
  });

  await step("the restriction ends on its date by itself", async () => {
    await site.sql(
      "update core_moderation_sanctions set \"startsAt\" = now() - interval '2 days', \"endsAt\" = now() - interval '1 minute' returning id",
    );
    expect(await comment()).toBe(201);
    await member.reload();
    await expect(member.getByRole("main")).toContainText("Ended");
    await expect(member.getByRole("main")).not.toContainText(
      "You can’t post right now",
    );
  });

  const staff = await visitor("administrator", { as: ada, staff: true });
  const holds = staff.getByRole("region", { name: "Account holds" });

  await step("an administrator puts the account on hold", async () => {
    await staff.goto(`/admin/core/users/${String(mia.id)}`);
    await staff.getByRole("tab", { name: "Password & passkeys" }).click();
    await holds.getByRole("button", { name: "Place hold: Security" }).click();
    await staff
      .getByRole("dialog", { name: "Place a security hold" })
      .getByRole("button", { name: "Place hold" })
      .click();
    await expect(holds).toContainText("On hold");
  });

  await step("the member is signed out and can't come back", async () => {
    await member.goto("/settings");
    await expect(member).toHaveURL(/\/login/);
    await signIn(member, mia);
    await expect(member.getByText("Your account is on hold")).toBeVisible();
    await expect(accountMenu(member, mia.name)).toHaveCount(0);
    expect(
      await (
        await site.guest()
      ).status("POST", `${CORE}/users/sign_in`, {
        email: mia.email,
        password: mia.password,
      }),
    ).toBe(403);
  });

  await step("releasing the hold lets the member in again", async () => {
    await holds.getByRole("button", { name: "Release hold: Security" }).click();
    await staff
      .getByRole("alertdialog")
      .getByRole("button", { name: "Release hold" })
      .click();
    await expect(holds).toContainText("No holds");
    // The old session stays over: only a new sign-in counts.
    await member.goto("/settings");
    await expect(member).toHaveURL(/\/login/);
    await signIn(member, mia);
    await expect(accountMenu(member, mia.name)).toBeVisible();
    await member.goto(TOPIC);
    await expect(member.getByRole("article", { name: TITLE })).toContainText(
      "Bring your own brushes.",
    );
  });
});
