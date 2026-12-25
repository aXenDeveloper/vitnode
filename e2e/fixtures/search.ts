import type { Page } from "@playwright/test";

import { type ApiClient, CORE } from "./site.ts";

/** A result on the search page, by any of its text. */
export const resultOf = (page: Page, title: string) =>
  page.getByRole("main").getByRole("article").filter({ hasText: title });

/** How many results the search page says it has. */
export const resultCount = (page: Page, count: number) =>
  page
    .getByRole("main")
    .getByText(`${String(count)} ${count === 1 ? "result" : "results"}`, {
      exact: true,
    });

export const openSearch = async (page: Page, word: string): Promise<void> => {
  await page.goto(`/search?search=${encodeURIComponent(word)}`);
};

/** What the search tells somebody about a word, without a browser. */
interface SearchAnswers {
  /** Topics counted beside the filters. */
  counted: number;
  /** Which answers hold one of the secret texts. */
  leaks: string[];
  /** Titles the result list, and its total, admit to. */
  titles: string[];
  total: number;
}

/**
 * Asks everything that answers a search for a word: the results, the
 * suggestions, the filter counts and the server's own HTML. `secrets` are texts
 * the asker must not see. Don't use the searched word: the page repeats it.
 */
export const askSearch = async (
  client: ApiClient,
  word: string,
  secrets: readonly string[],
): Promise<SearchAnswers> => {
  const query = `search=${encodeURIComponent(word)}`;
  const [results, suggestions, counts, html] = await Promise.all(
    [
      `${CORE}/search?${query}`,
      `${CORE}/search/suggest?${query}`,
      `${CORE}/search/facets?${query}`,
      `/search?${query}`,
    ].map(async path => {
      const answer = await client.context.get(path);
      if (!answer.ok()) {
        throw new Error(`${path} answered ${String(answer.status())}`);
      }

      return answer.text();
    }),
  );
  const { edges, pageInfo } = JSON.parse(results) as {
    edges: { title: string }[];
    pageInfo: { totalCount: number };
  };
  const { types } = JSON.parse(counts) as { types: Record<string, number> };

  return {
    counted: types["forum.topic"] ?? 0,
    leaks: Object.entries({ counts, html, results, suggestions })
      .filter(([, text]) => secrets.some(secret => text.includes(secret)))
      .map(([name]) => name),
    titles: edges.map(({ title }) => title).sort(),
    total: pageInfo.totalCount,
  };
};
