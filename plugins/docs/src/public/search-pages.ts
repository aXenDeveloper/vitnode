import type { SortedResult } from "fumadocs-core/search";

interface DocsSearchSection {
  /** The heading's id, for the link. */
  heading?: string;
  isHeading?: boolean;
  /** The table of a table row. */
  table?: string;
  text: string;
}

export type DocsSearchResult = SortedResult & { icon?: string };

export interface DocsSearchPage {
  breadcrumbs: string[];
  description: string;
  icon?: string;
  sections: DocsSearchSection[];
  title: string;
  url: string;
}

interface Term {
  anywhere: RegExp;
  wordStart: RegExp;
}

interface PageHit {
  page: DocsSearchPage;
  score: number;
  sections: DocsSearchSection[];
}

const MAX_QUERY_LENGTH = 100;
const MAX_PAGES = 10;
const MAX_SECTIONS_PER_PAGE = 3;
const MAX_TERMS = 8;
const STOP_WORDS = new Set(
  "a an and are do for how i in is of on or the to what with".split(" "),
);

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toTerm = (text: string): Term => {
  // "translations" also finds "translation".
  const source = escapeRegExp(
    text.length > 4 ? text.replace(/(?<!s)s$/, "") : text,
  );

  return {
    anywhere: new RegExp(source, "i"),
    wordStart: new RegExp(`(?<![\\p{L}\\p{N}])${source}`, "iu"),
  };
};

const toTerms = (query: string): Term[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const meaningful = words.filter(word => !STOP_WORDS.has(word));

  return (meaningful.length > 0 ? meaningful : words)
    .slice(0, MAX_TERMS)
    .map(toTerm);
};

const scoreText = (text: string, term: Term, weight: number): number => {
  if (term.wordStart.test(text)) return weight;

  return term.anywhere.test(text) ? weight / 2 : 0;
};

const matchPage = (
  page: DocsSearchPage,
  terms: Term[],
  phrase: Term,
): PageHit | undefined => {
  let score = 0;
  const matches = page.sections.map(section => ({ score: 0, section }));

  for (const term of terms) {
    let best = Math.max(
      scoreText(page.title, term, 12),
      scoreText(page.url, term, 6),
      scoreText(page.description, term, 4),
    );
    let mentions = 0;

    for (const match of matches) {
      const found = scoreText(
        match.section.text,
        term,
        match.section.isHeading ? 5 : 2,
      );
      if (found === 0) continue;
      match.score += found;
      mentions += 1;
      best = Math.max(best, found);
    }
    // Every word has to be somewhere on the page.
    if (best === 0) return undefined;
    score += best + Math.min(Math.log2(1 + mentions), 4);
  }

  if (phrase.wordStart.test(page.title)) {
    // The closer the title is to the query, the better.
    score += 10 + (10 * phrase.anywhere.source.length) / page.title.length;
  } else if (
    matches.some(
      match => match.score > 0 && phrase.anywhere.test(match.section.text),
    )
  ) {
    score += 3;
  }

  return {
    page,
    score,
    sections: matches
      .filter(match => match.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_SECTIONS_PER_PAGE)
      .map(match => match.section),
  };
};

/**
 * Finds the docs pages that contain every word of `query`, best match first,
 * each followed by its best sections. Scans the text instead of keeping a
 * full-text index, which takes about 30 MB: more than a Cloudflare Worker has
 * left next to the app.
 */
export const searchDocsPages = (
  pages: readonly DocsSearchPage[],
  input: string,
): DocsSearchResult[] => {
  const query = input.trim().slice(0, MAX_QUERY_LENGTH);
  const terms = toTerms(query);
  if (terms.length === 0) return [];
  const phrase = toTerm(query.trim());

  return pages
    .flatMap(page => matchPage(page, terms, phrase) ?? [])
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PAGES)
    .flatMap(({ page, sections }): DocsSearchResult[] => [
      {
        breadcrumbs: page.breadcrumbs,
        content: page.title,
        icon: page.icon,
        id: page.url,
        type: "page",
        url: page.url,
      },
      ...sections.map((section, index): SortedResult => ({
        content: section.text,
        id: `${page.url}#${index}`,
        type: section.isHeading ? "heading" : "text",
        url: section.heading ? `${page.url}#${section.heading}` : page.url,
        ...(section.table ? { table: section.table } : {}),
      })),
    ]);
};
