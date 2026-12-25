import type { Page } from "@playwright/test";

import {
  createForum,
  createTopic,
  grantModerator,
} from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { commentsOf, openUntilVisible } from "../fixtures/pages.ts";
import {
  attachToComment,
  changeMemberRole,
  commentWith,
  pdfOf,
} from "../fixtures/replies.ts";
import { FORUM } from "../fixtures/site.ts";

const TOPIC = "/forum/topics/1-which-lamp-for-the-pier";
const FILE = pdfOf("Fitting plan of the pier lamp");

/** The reply as member B wrote it, with its formatting and its file. */
const expectReply = async (page: Page): Promise<void> => {
  const reply = commentWith(page, "Pick steel bolts");
  await expect(reply).toHaveCount(1);
  await expect(reply.getByRole("strong")).toHaveText("galvanised");
  await expect(reply.getByRole("listitem").getByText("no rust")).toBeVisible();
  await expect(
    reply.getByRole("link", { name: /^fitting\.pdf/ }),
  ).toBeVisible();
};

journey("FOR-02", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  const harbour = await createForum(admin, "Harbour talk");
  const workshop = await createForum(admin, "Workshop");
  // Off for new roles. A new member's file would also wait for approval, as
  // a post with a link does.
  await changeMemberRole(admin, {
    editorUploadKinds: ["image", "attachment"],
    newMemberLinks: "allow",
  });
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  const olga = await site.register("Olga Overseer");
  await grantModerator(
    admin,
    olga,
    ["can_close", "can_edit", "can_move"].map(permission => ({
      module: "topic",
      permission,
      plugin: "@vitnode/forum",
      scope: "forum.forums",
    })),
  );
  await createTopic(mia, {
    forum: harbour,
    text: "Mine rusts away every winter.",
    title: "Which lamp for the pier?",
  });
  await createTopic(mia, {
    forum: workshop,
    text: "Two tins of green left.",
    title: "Paint to swap",
  });
  const author = await visitor("member B", { as: noah });
  const reader = await visitor("member A", { as: mia });
  const moderator = await visitor("moderator", { as: olga });
  const guest = await site.guest();

  await step("member B posts a formatted reply", async () => {
    await author.goto(TOPIC);
    const comments = commentsOf(author);
    await comments.getByRole("button", { name: "Write a comment…" }).click();
    await comments.getByRole("textbox", { name: "Your comment" }).click();
    await author.keyboard.type("Look for ");
    await comments.getByRole("button", { exact: true, name: "Bold" }).click();
    await author.keyboard.type("galvanised");
    await comments.getByRole("button", { exact: true, name: "Bold" }).click();
    await author.keyboard.type(" fittings:");
    await author.keyboard.press("Enter");
    await comments.getByRole("button", { name: "Bulleted list" }).click();
    await author.keyboard.type("no rust");
    await author.keyboard.press("Enter");
    await author.keyboard.type("no paint");
    await comments.getByRole("button", { name: "Post comment" }).click();
    await expect(commentWith(author, "galvanised")).toHaveCount(1);
  });

  await step(
    "its file and formatting survive an edit in the page",
    async () => {
      await attachToComment(noah, 1, {
        buffer: FILE,
        mimeType: "application/pdf",
        name: "fitting.pdf",
      });
      await openUntilVisible(author, TOPIC, page =>
        page.getByRole("link", { name: /^fitting\.pdf/ }),
      );
      await author
        .getByRole("button", { name: "More actions for the comment by Noah" })
        .click();
      await author.getByRole("menuitem", { name: "Edit" }).click();
      const editor = commentsOf(author).getByRole("textbox", {
        name: "Edit your comment",
      });
      await editor.getByText("fittings:").click();
      await author.keyboard.press("End");
      await author.keyboard.type(" Pick steel bolts.");
      await commentsOf(author)
        .getByRole("button", { name: "Save changes" })
        .click();
      await expect(editor).toHaveCount(0);
      await openUntilVisible(author, TOPIC, page =>
        commentWith(page, "Pick steel bolts"),
      );
      await expectReply(author);
    },
  );

  await step("member A reacts to it", async () => {
    await reader.goto(TOPIC);
    await expectReply(reader);
    const reply = commentWith(reader, "Pick steel bolts");
    await reply.getByRole("button", { name: "Add a reaction" }).click();
    await reader
      .getByRole("dialog", { name: "React" })
      .getByRole("button", { name: "Thanks" })
      .click();
    await expect(
      reply.getByRole("button", {
        name: "Thanks: 1 reaction, including yours",
      }),
    ).toBeVisible();
  });

  await step("a moderator moves and renames the topic", async () => {
    await moderator.goto(TOPIC);
    await moderator.getByRole("button", { name: "More topic actions" }).click();
    await moderator.getByRole("menuitem", { name: "Move topic" }).click();
    const dialog = moderator.getByRole("dialog", { name: "Move topic" });
    await dialog.getByRole("button", { name: "Forum" }).click();
    await moderator.getByRole("option", { name: "Workshop" }).click();
    await dialog.getByRole("button", { name: "Move topic" }).click();
    await expect(
      moderator.getByRole("link", { name: "Back to Workshop" }),
    ).toBeVisible();

    await moderator
      .getByRole("navigation", { name: "Topic actions" })
      .getByRole("link", { name: "Edit" })
      .click();
    await moderator
      .getByRole("textbox", { name: "Title" })
      .fill("Which lamp for the old pier?");
    await moderator.getByRole("button", { name: "Save changes" }).click();
    await expect(moderator.getByText("Topic saved")).toBeVisible();
    await moderator.getByRole("link", { name: "Back to the topic" }).click();
    await expect(
      moderator.getByRole("heading", {
        level: 1,
        name: "Which lamp for the old pier?",
      }),
    ).toBeVisible();
  });

  await step("the old link leads to the same reply", async () => {
    await openUntilVisible(reader, TOPIC, page =>
      page.getByRole("heading", { level: 1, name: /the old pier\?$/ }),
    );
    await expect(
      reader.getByRole("link", { name: "Back to Workshop" }),
    ).toBeVisible();
    await expectReply(reader);
    await expect(
      commentWith(reader, "Pick steel bolts").getByRole("button", {
        name: "Thanks: 1 reaction, including yours",
      }),
    ).toBeVisible();

    // The same file for a guest, from the address in the server's HTML.
    const html = await (await guest.context.get(TOPIC)).text();
    expect(html).toContain("<strong>galvanised</strong>");
    const [, href] =
      /href="([^"]+\/content\/comments\/1\/files\/[^"]+)"/.exec(html) ?? [];
    // Only the path: with a single app's documented settings the address
    // starts with http://localhost:3000, wherever the site runs.
    const file = await guest.context.get(new URL(href).pathname);
    expect(file.headers()["content-type"]).toContain("application/pdf");
    expect((await file.body()).equals(FILE)).toBe(true);
  });

  await step("the lists of both forums agree", async () => {
    await moderator.getByRole("button", { name: "More topic actions" }).click();
    await moderator.getByRole("menuitem", { name: "Pin topic" }).click();
    await expect(moderator.getByText("Topic pinned")).toBeVisible();

    await author.goto("/forum/workshop?sort=new");
    const titles = author
      .getByRole("main")
      .getByRole("link", { name: /^(?:Paint to swap|Which lamp)/ });
    await expect(titles.first()).toHaveText("Which lamp for the old pier?");
    await author.goto("/forum/harbour-talk");
    await expect(titles).toHaveCount(0);
  });

  await step("closed, it takes no more replies", async () => {
    const reply = {
      values: {
        body: {
          content: [
            { content: [{ text: "Late.", type: "text" }], type: "paragraph" },
          ],
          type: "doc",
        },
        parent: null,
        topic: 1,
      },
    };
    const write = commentsOf(author).getByRole("button", {
      name: "Write a comment…",
    });
    await moderator.getByRole("button", { name: "More topic actions" }).click();
    await moderator.getByRole("menuitem", { name: "Close topic" }).click();
    await expect(moderator.getByText("Topic closed")).toBeVisible();
    await openUntilVisible(author, TOPIC, page =>
      page.getByText("Comments are closed"),
    );
    await expectReply(author);
    await expect(write).toHaveCount(0);
    expect(
      await noah.api.status("POST", `${FORUM}/content/comments`, reply),
    ).toBe(403);
  });
});
