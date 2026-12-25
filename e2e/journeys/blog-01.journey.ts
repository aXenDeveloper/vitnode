import {
  articleEditor,
  articleFaces,
  articleRow,
  confirmWith,
  createCategory,
  hiddenEverywhere,
  pickOption,
  retype,
  searchTitles,
  shownEverywhere,
} from "../fixtures/articles.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { BLOG } from "../fixtures/site.ts";

const SLUG = "quillfeather-lanterns";
const DRAFTED = {
  slug: SLUG,
  title: "Quillfeather lanterns",
  word: "marblewick",
};
const EDITED = {
  slug: SLUG,
  title: "Quillfeather beacons",
  word: "candlemoss",
};

journey("BLOG-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  await createCategory(await site.staff(ada), "Harbour news");
  const editor = await visitor("editor", { as: ada, staff: true });
  const guest = await visitor("guest");
  const api = await site.guest();
  const { button, content, title } = articleEditor(editor);

  await step("the editor saves a draft no guest can find", async () => {
    // Read before anything exists, so the list starts out cached.
    await guest.goto("/blog");
    await expect(
      guest.getByRole("heading", { name: "No articles yet" }),
    ).toBeVisible();

    await editor.goto("/admin/blog/articles/create");
    await title.fill(DRAFTED.title);
    await retype(editor, content, "The marblewick opens at dusk.");
    await pickOption(editor, { field: "Categories", option: "Harbour news" });
    await pickOption(editor, { field: "Authors", option: "Ada Admin" });
    await button("Save as draft").click();
    await expect(editor.getByText("Article created")).toBeVisible();

    await editor.goto("/admin/blog/articles");
    await expect(articleRow(editor, DRAFTED.title)).toContainText("Draft");
    expect(await articleFaces(api, DRAFTED)).toEqual(hiddenEverywhere);
    await guest.goto(`/blog/article/${SLUG}`);
    await expect(
      guest.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
  });

  await step("published, it is in every public place", async () => {
    const row = articleRow(editor, DRAFTED.title);
    await row.getByRole("button", { name: "Publish" }).click();
    await confirmWith(editor, "Publish article");
    await expect(row).toContainText("Published");

    await expect
      .poll(async () => articleFaces(api, DRAFTED))
      .toEqual(shownEverywhere(DRAFTED.title));
    await guest.goto("/blog");
    await guest.getByRole("link", { name: DRAFTED.title }).click();
    await expect(
      guest.getByRole("heading", { level: 1, name: DRAFTED.title }),
    ).toBeVisible();
    await expect(guest.getByRole("article")).toContainText(
      "The marblewick opens at dusk.",
    );
  });

  await step("an edit replaces the old words everywhere", async () => {
    await articleRow(editor, DRAFTED.title)
      .getByRole("button", { name: "Edit" })
      .click();
    await expect(title).toHaveValue(DRAFTED.title);
    await title.fill(EDITED.title);
    await retype(editor, content, "The candlemoss glows until dawn.");
    await button("Save changes").click();
    await expect(editor.getByText("Article updated")).toBeVisible();
    await editor.reload();
    await expect(title).toHaveValue(EDITED.title);

    await expect
      .poll(async () => articleFaces(api, EDITED))
      .toEqual(shownEverywhere(EDITED.title));
    // The old title and words are gone, the address stayed.
    expect(await searchTitles(api, DRAFTED.word)).toEqual([]);
    expect(await articleFaces(api, DRAFTED)).toMatchObject({
      apiList: false,
      list: false,
      page: 200,
      pageShows: false,
    });
    await guest.goto(`/search?search=${EDITED.word}`);
    await expect(
      guest.getByRole("main").getByRole("link", { name: EDITED.title }),
    ).toHaveAttribute("href", `/blog/article/${SLUG}`);
  });

  await step("hidden, it is gone at once", async () => {
    await editor.goto("/admin/blog/articles");
    const row = articleRow(editor, EDITED.title);
    await row.getByRole("button", { name: "More actions" }).click();
    await editor.getByRole("menuitem", { name: "Hide" }).click();
    await confirmWith(editor, "Hide article");
    await expect(
      row.getByRole("img", { name: "Article hidden" }),
    ).toBeVisible();

    // Both pages were cached a moment ago, and neither may answer from there.
    expect(await articleFaces(api, EDITED)).toEqual(hiddenEverywhere);
    await guest.goto(`/blog/article/${SLUG}`);
    await expect(
      guest.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
    // Without a page load too: the browser asks for the list by itself.
    await guest
      .getByRole("banner")
      .getByRole("link", { exact: true, name: "Blog" })
      .click();
    await expect(
      guest.getByRole("heading", { name: "No articles yet" }),
    ).toBeVisible();
    // Its editor still reads it, with a note why others don't.
    await editor.goto(`/blog/article/${SLUG}`);
    await expect(editor.getByRole("alert")).toContainText(
      "This article is hidden",
    );
  });

  await step("shown again, it has its address and date back", async () => {
    const [[published]] = await site.sql(
      'select extract(epoch from "publishedAt") from blog_posts',
    );
    await editor.goto("/admin/blog/articles");
    const row = articleRow(editor, EDITED.title);
    await row.getByRole("button", { name: "More actions" }).click();
    await editor.getByRole("menuitem", { name: "Unhide" }).click();
    await confirmWith(editor, "Unhide article");

    await expect
      .poll(async () => articleFaces(api, EDITED))
      .toEqual(shownEverywhere(EDITED.title));
    const { publishedAt } = await api.send<{ publishedAt: string }>(
      "GET",
      `${BLOG}/content/blog/${SLUG}`,
    );
    expect(Date.parse(publishedAt) / 1000).toBeCloseTo(Number(published), 2);
  });
});
