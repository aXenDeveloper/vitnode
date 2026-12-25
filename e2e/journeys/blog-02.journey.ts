import {
  articleEditor,
  articleRow,
  confirmWith,
  createCategory,
  createDraft,
  retype,
} from "../fixtures/articles.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { openUntilVisible } from "../fixtures/pages.ts";
import { BLOG } from "../fixtures/site.ts";

const ENGLISH = {
  path: "/blog/article/lamps-on-the-pier",
  text: "The lamps burn all night.",
  title: "Lamps on the pier",
};
const POLISH = {
  path: "/pl/blog/article/lampy-na-molo",
  text: "Lampy świecą całą noc.",
  title: "Lampy na molo",
};
const POLISH_EDIT = "Lampy świecą tylko zimą.";
const POSTS = `${BLOG}/admin/content/posts`;

/** A local time as a date and time field takes it. */
const inField = (time: Date): string => {
  const two = (value: number) => String(value).padStart(2, "0");

  return `${String(time.getFullYear())}-${two(time.getMonth() + 1)}-${two(time.getDate())}T${two(time.getHours())}:${two(time.getMinutes())}`;
};

journey("BLOG-02", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const admin = await site.staff(ada);
  const id = await createDraft(admin, {
    author: ada,
    category: await createCategory(admin, "Harbour notes"),
    text: ENGLISH.text,
    title: ENGLISH.title,
  });
  const editor = await visitor("administrator", { as: ada, staff: true });
  const reader = await visitor("guest");
  const guest = await site.guest();
  const statusOf = async (path: string) =>
    (await guest.context.get(path)).status();
  /** Which of these words a guest's page has once the last change is there. */
  const expectArticle = async (
    path: string,
    { has, not }: { has: string; not: string },
  ) =>
    expect
      .poll(
        async () => {
          const html = await (await guest.context.get(path)).text();

          return { has: html.includes(has), not: html.includes(not) };
        },
        { message: `${path} has "${has}" and not "${not}"` },
      )
      .toEqual({ has: true, not: false });

  const editPolish = async (text: string, title?: string) => {
    await editor.goto(`/admin/blog/articles/${String(id)}/edit`);
    await editor
      .getByRole("main")
      .getByRole("tab", { name: /^Polski/ })
      .first()
      .click();
    const { button, content, title: titleField } = articleEditor(editor);
    if (title !== undefined) await titleField.fill(title);
    else await expect(titleField).toHaveValue(POLISH.title);
    await retype(editor, content, text);
    await button("Save changes").click();
    await expect(editor.getByText("Article updated")).toBeVisible();
  };
  const openRowMenu = async (item: string) => {
    await editor.goto("/admin/blog/articles");
    await articleRow(editor, ENGLISH.title)
      .getByRole("button", { name: "More actions" })
      .click();
    await editor.getByRole("menuitem", { name: item }).click();
  };

  await step("the draft is translated into Polish", async () => {
    await editPolish(POLISH.text, POLISH.title);
    for (const { path } of [ENGLISH, POLISH]) {
      expect(await statusOf(path)).toBe(404);
    }
  });

  await step("it is booked for tomorrow and waits", async () => {
    await openRowMenu("Schedule");
    const dialog = editor.getByRole("dialog", { name: "Schedule article" });
    await dialog.getByRole("combobox", { name: "What should happen" }).click();
    await editor.getByRole("option", { exact: true, name: "Publish" }).click();
    await dialog
      .getByRole("textbox", { name: "When" })
      .fill(inField(new Date(Date.now() + 24 * 60 * 60 * 1000)));
    await dialog.getByRole("button", { name: "Add schedule" }).click();
    await expect(dialog.getByRole("listitem")).toContainText("Pending");

    await site.tick("process-queue");
    expect(await statusOf(ENGLISH.path)).toBe(404);
    expect(await statusOf(POLISH.path)).toBe(404);
  });

  await step("the scheduler publishes both languages", async () => {
    // A day passes: no interface can move a booking that is already made.
    await site.sql(
      `update core_content_schedules set "scheduledFor" = now() - interval '1 minute' where status = 'pending' returning id`,
    );
    await site.sql(
      `update core_queue set "availableAt" = now() - interval '1 minute' where status = 'pending' and "availableAt" > now() returning id`,
    );
    await site.tick("process-queue");

    await openUntilVisible(reader, ENGLISH.path, page =>
      page.getByRole("heading", { level: 1, name: ENGLISH.title }),
    );
    await expect(reader.getByText(ENGLISH.text)).toBeVisible();
    await openUntilVisible(reader, POLISH.path, page =>
      page.getByRole("heading", { level: 1, name: POLISH.title }),
    );
    await expect(reader.getByText(POLISH.text)).toBeVisible();
    await expect(reader.locator("html")).toHaveAttribute("lang", "pl");
    await expect(reader.getByText(ENGLISH.text)).toHaveCount(0);
    // The English address in Polish leads to the Polish one.
    const moved = await guest.context.get(`/pl${ENGLISH.path}`);
    expect(new URL(moved.url()).pathname).toBe(POLISH.path);
  });

  await step("a Polish edit leaves the English text alone", async () => {
    await editPolish(POLISH_EDIT);
    await openUntilVisible(reader, POLISH.path, page =>
      page.getByText(POLISH_EDIT),
    );
    await expectArticle(ENGLISH.path, { has: ENGLISH.text, not: POLISH_EDIT });
  });

  await step("the earlier Polish text is restored", async () => {
    // Only the API can: History in the AdminCP lists the versions of what the
    // languages share, and restoring one of those leaves every text as it is.
    const revisions = `${POSTS}/${String(id)}/translations/pl/revisions`;
    const { edges } = await admin.send<{
      edges: { id: number; operation: string; version: number }[];
    }>("GET", revisions);
    expect(edges[0]?.operation).toBe("update");
    await admin.send("POST", `${revisions}/${String(edges[1]?.id)}/restore`, {
      expectedVersion: edges[0]?.version,
    });
    await expectArticle(POLISH.path, { has: POLISH.text, not: POLISH_EDIT });
    await expectArticle(ENGLISH.path, { has: ENGLISH.text, not: POLISH.text });
  });

  await step("the earlier category is restored from History", async () => {
    const repairs = await createCategory(admin, "Repairs");
    const { version } = await admin.send<{ version: number }>(
      "GET",
      `${POSTS}/${String(id)}`,
    );
    await admin.send("PUT", `${POSTS}/${String(id)}`, {
      expectedVersion: version,
      values: { categoryId: [repairs] },
    });
    await expectArticle(ENGLISH.path, {
      has: "/blog/category/repairs",
      not: "/blog/category/harbour-notes",
    });

    await openRowMenu("History");
    const history = editor.getByRole("dialog", { name: "Version history" });
    await history
      .getByRole("button", { name: `Restore version ${String(version)}?` })
      .click();
    await confirmWith(editor, "Restore this version");
    await expect(editor.getByText("Article restored")).toBeVisible();
    await expectArticle(ENGLISH.path, {
      has: "/blog/category/harbour-notes",
      not: "/blog/category/repairs",
    });
  });
});
