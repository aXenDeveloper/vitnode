import type { Page } from "@playwright/test";

import { expect, journey, step } from "../fixtures/journey.ts";
import { commentsOf, openUntilVisible } from "../fixtures/pages.ts";
import { FORUM } from "../fixtures/site.ts";

journey("FOR-01", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  await admin.send("POST", `${FORUM}/admin/content/forum_forums`, {
    name: "Harbour talk",
  });
  const mia = await visitor("member A", {
    as: await site.register("Mia Member"),
  });
  const noah = await visitor("member B", {
    as: await site.register("Noah Neighbour"),
  });

  await step("member A posts a topic", async () => {
    await mia.goto("/forum/harbour-talk");
    await mia
      .getByRole("main")
      .getByRole("link", { name: "New topic" })
      .first()
      .click();
    await mia
      .getByRole("textbox", { name: "Title" })
      .fill("Where do gulls sleep?");
    await mia
      .getByRole("textbox", { name: "Message" })
      .fill("Asking for a friend at the pier.");
    await mia.getByRole("button", { name: "Post topic" }).click();
    await expect(mia).toHaveURL(/\/forum\/topics\/1-where-do-gulls-sleep$/);
  });

  await step("member B finds the topic and replies", async () => {
    const topic = (page: Page) =>
      page.getByRole("link", { name: "Where do gulls sleep?" });
    await openUntilVisible(noah, "/forum/harbour-talk", topic);
    await topic(noah).click();
    await expect(
      noah.getByRole("article", { name: "Where do gulls sleep?" }),
    ).toContainText("Asking for a friend at the pier.");
    const comments = commentsOf(noah);
    await comments.getByRole("button", { name: "Write a comment…" }).click();
    await comments
      .getByRole("textbox", { name: "Your comment" })
      .fill("On the breakwater, one eye open.");
    await comments.getByRole("button", { name: "Post comment" }).click();
    await expect(
      comments.getByRole("listitem").filter({ hasText: "one eye open" }),
    ).toHaveCount(1);
  });

  await step("member A reads the reply after a reload", async () => {
    await mia.reload();
    const reply = commentsOf(mia)
      .getByRole("listitem")
      .filter({ hasText: "On the breakwater, one eye open." });
    await expect(reply).toHaveCount(1);
    await expect(reply).toContainText("Noah Neighbour");
  });

  await step("the reply survives a restart of the server", async () => {
    await site.restart();
    await mia.reload();
    await expect(commentsOf(mia)).toContainText("one eye open");
  });
});
