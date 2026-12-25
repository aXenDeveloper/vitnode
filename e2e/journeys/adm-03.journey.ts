import type { Page } from "@playwright/test";

import { createForum, grantModerator } from "../fixtures/community.ts";
import { expect, journey, keepScreenshot, step } from "../fixtures/journey.ts";
import { accountMenu } from "../fixtures/pages.ts";
import { type ApiClient, CORE } from "../fixtures/site.ts";

const editorOf = (page: Page) =>
  page.getByRole("complementary", { name: "Editing page" });

const openEditor = async (page: Page, name: string): Promise<void> => {
  await accountMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Edit widgets" }).click();
  await expect(editorOf(page)).toBeVisible();
};

const addWidget = async (page: Page, zone: number, widget: string) => {
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add widget" })
    .nth(zone)
    .click();
  await editorOf(page)
    .getByRole("button", { name: `Add the ${widget} widget` })
    .click();
  await expect(
    editorOf(page).getByRole("heading", { exact: true, name: widget }),
  ).toBeVisible();
};

const removeWidget = async (page: Page, widget: string): Promise<void> => {
  await page
    .getByRole("main")
    .getByRole("button", { name: `Select the ${widget} widget` })
    .click();
  await editorOf(page)
    .getByRole("button", { name: `Remove the ${widget} widget` })
    .click();
};

const saveLayout = async (page: Page): Promise<void> => {
  await editorOf(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Page saved")).toBeVisible();
  await editorOf(page).getByRole("button", { name: "Finish editing" }).click();
  await expect(editorOf(page)).toBeHidden();
};

/**
 * Arrives from another page. Navigation inside the site reads the layout from
 * the API; saving one doesn't renew the cached HTML of a page already visited.
 */
const openForumByLink = async (page: Page): Promise<void> => {
  await page.goto("/blog");
  await page
    .getByRole("banner")
    .getByRole("link", { exact: true, name: "Forum" })
    .click();
  await expect(
    page.getByRole("main").getByRole("navigation", { name: "Forums" }),
  ).toBeVisible();
};

/** An attempt to empty the forum page without the editor. */
const emptyLayout = async (client: ApiClient, pageId: string) =>
  client.status("PUT", `${CORE}/pages/layout`, {
    expectedZones: { header: [] },
    pageId,
    zones: { header: [] },
  });

journey("ADM-03", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  await createForum(admin, "Harbour talk");
  const mia = await site.register("Mia Moderator");
  const noah = await site.register("Noah Neighbour");
  await grantModerator(admin, mia, [
    {
      module: "widgets",
      permission: "can_edit",
      plugin: "@vitnode/forum",
    },
  ]);
  const editor = await visitor("staff", { as: mia });
  const guest = await visitor("guest");
  const main = editor.getByRole("main");
  const warning = (page: Page) =>
    page.getByRole("heading", { name: "Storm warning" });

  await step("only staff with the permission may arrange widgets", async () => {
    const member = await visitor("member", { as: noah });
    await member.goto("/forum");
    await accountMenu(member, noah.name).click();
    await expect(
      member.getByRole("menuitem", { name: /settings/i }),
    ).toBeVisible();
    await expect(
      member.getByRole("menuitem", { name: "Edit widgets" }),
    ).toBeHidden();
    expect(await emptyLayout(noah.api, "forum:home")).toBe(403);
    expect(await emptyLayout(await site.guest(), "forum:home")).toBe(403);
    // The grant is for the forum's pages, not for every plugin's.
    expect(await emptyLayout(mia.api, "blog:article")).toBe(403);
  });

  await step("place two widgets and save", async () => {
    await editor.goto("/forum");
    await openEditor(editor, mia.name);
    const properties = editorOf(editor);
    await addWidget(editor, 0, "Hero");
    await properties
      .getByRole("textbox", { name: "Title" })
      .fill("Storm warning");
    await addWidget(editor, 1, "Text");
    await properties
      .getByRole("textbox", { name: "Body" })
      .fill("Double your mooring lines tonight.");
    await saveLayout(editor);
  });

  await step("a guest sees them in their places", async () => {
    const { context } = await site.guest();
    // Nobody opened the Polish page yet, so this is the server's own render.
    const html = await (await context.get("/pl/forum")).text();
    expect(html.includes("Storm warning"), "the page as it is sent").toBe(true);
    expect(html.includes('lang="pl"'), "in its own language").toBe(true);
    await openForumByLink(guest);
    await expect(warning(guest)).toBeVisible();
    const side = guest.getByRole("main").getByRole("complementary");
    await expect(side).toContainText("Double your mooring lines tonight.");
    await expect(side).not.toContainText("Storm warning");
    await expect(guest.getByRole("button", { name: "Add widget" })).toHaveCount(
      0,
    );
    await keepScreenshot(guest, "widgets");
  });

  await step("a change that was not saved can be taken back", async () => {
    await openForumByLink(editor);
    await expect(warning(editor)).toBeVisible();
    await openEditor(editor, mia.name);
    await removeWidget(editor, "Hero");
    await expect(warning(editor)).toBeHidden();
    await editorOf(editor)
      .getByRole("button", { name: "Discard changes" })
      .click();
    await editor
      .getByRole("alertdialog")
      .getByRole("button", { name: "Discard changes" })
      .click();
    await expect(warning(editor)).toBeVisible();
  });

  await step("remove the widgets and find the page as it was", async () => {
    await removeWidget(editor, "Hero");
    await removeWidget(editor, "Text");
    await saveLayout(editor);
    await openForumByLink(editor);
    await expect(warning(editor)).toBeHidden();
    await expect(
      main.getByRole("navigation", { name: "Forums" }),
    ).toContainText("Harbour talk");
    await openForumByLink(guest);
    await expect(warning(guest)).toBeHidden();
    await expect(guest.getByRole("main")).not.toContainText("mooring lines");
  });
});
