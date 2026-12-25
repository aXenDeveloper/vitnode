import { expect, type Locator, type Page } from "@playwright/test";

import { textDocument } from "./community.ts";
import { type Account, type ApiClient, BLOG, CORE } from "./site.ts";

/** What the blog's article editor lets an editor do. */
export const articleEditor = (page: Page) => {
  const main = page.getByRole("main");

  return {
    // The editor has the same buttons twice: in its header and in a bar that
    // follows the scroll.
    button: (name: string) =>
      main.getByRole("button", { exact: true, name }).first(),
    content: main.getByRole("textbox", { exact: true, name: "Content" }),
    title: main.getByRole("textbox", { exact: true, name: "Title" }),
  };
};

export const articleRow = (page: Page, title: string): Locator =>
  page.getByRole("main").getByRole("row").filter({ hasText: title });

/** Picks one option of a labelled search field and closes the list again. */
export const pickOption = async (
  page: Page,
  { field, option }: { field: string; option: string },
): Promise<void> => {
  await page.getByRole("main").getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
};

/** Replaces everything in a rich text field, as a person would. */
export const retype = async (
  page: Page,
  field: Locator,
  text: string,
): Promise<void> => {
  await field.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
  await expect(field).toHaveText(text);
};

/** Confirms the question an action asks first, by the name of its button. */
export const confirmWith = async (page: Page, name: string): Promise<void> => {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name }).click();
  await expect(dialog).toHaveCount(0);
};

export const createCategory = async (
  admin: ApiClient,
  name: string,
): Promise<number> => {
  const { id } = await admin.send<{ id: number }>(
    "POST",
    `${BLOG}/admin/content/categories/localized`,
    { translations: [{ locale: "en", values: { name } }], values: {} },
  );

  return id;
};

/** An unpublished article, for journeys that are about what happens next. */
export const createDraft = async (
  admin: ApiClient,
  {
    author,
    category,
    text,
    title,
  }: { author: Account; category: number; text: string; title: string },
): Promise<number> => {
  const { id } = await admin.send<{ id: number }>(
    "POST",
    `${BLOG}/admin/content/posts/localized`,
    {
      translations: [
        { locale: "en", values: { content: textDocument(text), title } },
      ],
      values: { authorId: [author.id], categoryId: [category] },
    },
  );

  return id;
};

interface SearchAnswer {
  edges: { content: string; title: string; url: string }[];
}

/** The titles the search answers for a word. */
export const searchTitles = async (
  { send }: ApiClient,
  word: string,
): Promise<string[]> => {
  const { edges } = await send<SearchAnswer>(
    "GET",
    `${CORE}/search?search=${encodeURIComponent(word)}`,
  );

  return edges.map(({ title }) => title);
};

/** Where a guest can come across an article. */
interface ArticleFaces {
  api: number;
  apiList: boolean;
  list: boolean;
  page: number;
  /** The words of the article in the HTML before any script ran. */
  pageShows: boolean;
  search: string[];
  sitemap: boolean;
}

export const hiddenEverywhere: ArticleFaces = {
  api: 404,
  apiList: false,
  list: false,
  page: 404,
  pageShows: false,
  search: [],
  sitemap: false,
};

export const shownEverywhere = (title: string): ArticleFaces => ({
  api: 200,
  apiList: true,
  list: true,
  page: 200,
  pageShows: true,
  search: [title],
  sitemap: true,
});

/** Reads every public place of an article without a browser. */
export const articleFaces = async (
  guest: ApiClient,
  { slug, title, word }: { slug: string; title: string; word: string },
): Promise<ArticleFaces> => {
  const read = async (path: string) => {
    const response = await guest.context.get(path);

    return { status: response.status(), text: await response.text() };
  };
  const page = await read(`/blog/article/${slug}`);

  return {
    api: await guest.status("GET", `${BLOG}/content/blog/${slug}`),
    apiList: (await read(`${BLOG}/content/blog`)).text.includes(title),
    list: (await read("/blog")).text.includes(title),
    page: page.status,
    pageShows: page.text.includes(title) || page.text.includes(word),
    search: await searchTitles(guest, word),
    sitemap: (await read("/sitemap-blog-en-1.xml")).text.includes(
      `/blog/article/${slug}<`,
    ),
  };
};
