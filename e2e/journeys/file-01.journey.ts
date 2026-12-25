import type { Page } from "@playwright/test";

import { readFile } from "node:fs/promises";

import {
  articleEditor,
  articleRow,
  confirmWith,
  createCategory,
  pickOption,
} from "../fixtures/articles.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { openMenuGroup } from "../fixtures/pages.ts";
import { type Account, BLOG, CORE } from "../fixtures/site.ts";

const TITLE = "Crew plan";
const NAME = "crew plan.pdf";
const PAGE = "/blog/article/crew-plan";
// Every byte value once, so a change of encoding on the way can't hide.
const BYTES = Buffer.concat([
  Buffer.from("%PDF-1.4\n"),
  Buffer.from(Uint8Array.from({ length: 256 }, (_, index) => index)),
  Buffer.from("\n%%EOF\n"),
]);

/** Downloads as the browser of a reader does, and answers what it saved. */
const download = async (page: Page, path: string) => {
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    page.evaluate(address => {
      location.assign(address);
    }, path),
  ]);

  return {
    bytes: await readFile(await saved.path()),
    name: saved.suggestedFilename(),
  };
};

journey("FILE-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const admin = await site.staff(ada);
  const mia = await site.register("Mia Member");
  const ben = await site.register("Ben Baker");
  const category = await createCategory(admin, "Crew papers");
  const { id: crew } = await admin.send<{ id: number }>(
    "POST",
    `${CORE}/admin/roles/create`,
    { name: [{ languageCode: "en", value: "Crew" }] },
  );
  const rule = { mode: "roles", roleIds: [crew] };
  await admin.send(
    "PUT",
    `${BLOG}/admin/content/categories/${String(category)}/access`,
    { overrides: { downloadAttachments: rule, read: rule } },
  );
  const { edges: roles } = await admin.send<{
    edges: { default: boolean; id: number }[];
  }>("GET", `${CORE}/admin/roles/list?first=100&orderBy=id&order=asc`);
  const setCrew = async ({ id }: Account, member: boolean) =>
    admin.send("PATCH", `${CORE}/admin/users/${String(id)}`, {
      roleId: roles.find(role => role.default)?.id,
      secondaryRoleIds: member ? [crew] : [],
    });
  await setCrew(mia, true);

  const editor = await visitor("administrator", { as: ada, staff: true });
  await step("an administrator attaches a file to an article", async () => {
    await editor.goto("/admin/blog/articles/create");
    const { button, content, title } = articleEditor(editor);
    await title.fill(TITLE);
    await content.click();
    await editor.keyboard.type("Read this first.");
    await button("Insert").click();
    const [chooser] = await Promise.all([
      editor.waitForEvent("filechooser"),
      editor.getByRole("menuitem", { name: /^File/ }).click(),
    ]);
    await chooser.setFiles({
      buffer: BYTES,
      mimeType: "application/pdf",
      name: NAME,
    });
    await expect(
      content.getByRole("button", { name: `Open ${NAME}` }),
    ).toBeVisible();
    await pickOption(editor, { field: "Categories", option: "Crew papers" });
    await pickOption(editor, { field: "Authors", option: ada.name });
    await button("Publish").click();
    await expect(editor.getByText("Article published")).toBeVisible();
  });

  const member = await visitor("member A", { as: mia });
  const link = member
    .getByRole("article")
    .getByRole("link", { name: new RegExp(`^${NAME}`) });
  let path = "";
  await step("member A downloads the same bytes", async () => {
    await member.goto(PAGE);
    await expect(link).toBeVisible();
    // Only the path: without VITNODE_API_URL, which the docs tell a single app
    // to leave unset, the link names http://localhost:3000 on every site.
    path = new URL((await link.getAttribute("href")) ?? "").pathname;
    const saved = await download(member, path);
    expect(saved.name).toBe(NAME);
    expect(saved.bytes.equals(BYTES)).toBe(true);
  });

  const guest = await site.guest();
  const statuses = async () => ({
    guest: await guest.status("GET", path),
    memberA: await mia.api.status("GET", path),
    memberB: await ben.api.status("GET", path),
  });
  await step("nobody without access to the article gets it", async () => {
    expect(await statuses()).toEqual({
      guest: 404,
      memberA: 200,
      memberB: 404,
    });
    // Not by its number in another place either.
    const own = `${CORE}/users/files/${path.split("/").at(-1) ?? ""}/download`;
    expect(await ben.api.status("GET", own)).toBe(404);
    expect(await guest.status("GET", own)).toBe(401);
    const other = await visitor("member B", { as: ben });
    await other.goto(PAGE);
    await expect(
      other.getByRole("heading", { name: "You don’t have access here" }),
    ).toBeVisible();
    await expect(other.getByText(NAME)).toHaveCount(0);
  });

  await step("losing the role ends the access at once", async () => {
    await setCrew(mia, false);
    expect(await statuses()).toEqual({
      guest: 404,
      memberA: 404,
      memberB: 404,
    });
    await setCrew(mia, true);
    expect(await statuses()).toEqual({
      guest: 404,
      memberA: 200,
      memberB: 404,
    });
  });

  await step("hiding the article hides its file", async () => {
    await editor.goto("/admin/blog/articles");
    const row = articleRow(editor, TITLE);
    await row.getByRole("button", { name: "More actions" }).click();
    await editor.getByRole("menuitem", { name: "Hide" }).click();
    await confirmWith(editor, "Hide article");
    expect(await statuses()).toEqual({
      guest: 404,
      memberA: 404,
      memberB: 404,
    });
    await row.getByRole("button", { name: "More actions" }).click();
    await editor.getByRole("menuitem", { name: "Unhide" }).click();
    await confirmWith(editor, "Unhide article");
    expect((await statuses()).memberA).toBe(200);
  });

  await step("deleting the article ends every reader's access", async () => {
    await articleRow(editor, TITLE)
      .getByRole("button", { name: "More actions" })
      .click();
    await editor.getByRole("menuitem", { name: "Delete" }).click();
    await confirmWith(editor, "Delete");
    await expect(articleRow(editor, TITLE)).toHaveCount(0);
    expect(await statuses()).toEqual({
      guest: 404,
      memberA: 404,
      memberB: 404,
    });
  });

  await step("the administrator deletes the file that is left", async () => {
    const stored = `${CORE}/admin/files/${path.split("/").at(-1) ?? ""}/download`;
    const kept = await admin.context.get(stored);
    expect((await kept.body()).equals(BYTES)).toBe(true);
    // Through the menu: right after loading this page by its address, the click
    // on "Delete" once opened no dialog.
    const menu = editor.getByRole("navigation", { name: "Main navigation" });
    await openMenuGroup(menu, "System");
    await menu.getByRole("link", { exact: true, name: "Files" }).click();
    const row = editor.getByRole("row").filter({ hasText: NAME });
    await row.getByRole("button", { name: "Delete" }).click();
    await confirmWith(editor, "Delete file");
    await expect(editor.getByText("File deleted")).toBeVisible();
    await expect(row).toHaveCount(0);
    expect(await admin.status("GET", stored)).toBe(404);
  });
});
