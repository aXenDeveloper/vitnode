import type { AdminSearchNavItem } from "./flatten-nav";

/**
 * Lower-cased, accent-free text, so "uzytkownicy" finds "Użytkownicy" and
 * "Wyszukiwanie" finds "wyszukiwanie" whatever language the AdminCP is in.
 */
export const normalizeAdminSearchText = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .toLowerCase();

export const adminSearchTokens = (query: string): string[] =>
  normalizeAdminSearchText(query).split(/\s+/).filter(Boolean);

const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

const words = (text: string): string[] =>
  text.split(WORD_SPLIT).filter(Boolean);

/** Letters of `token`, in order, inside one word that starts with the same letter. */
const isWordAbbreviation = (word: string, token: string): boolean => {
  if (token.length < 2 || !word.startsWith(token.charAt(0))) return false;

  let position = 0;
  for (const char of word) {
    if (char === token[position]) position += 1;
    if (position === token.length) return true;
  }

  return false;
};

/** One insertion, deletion, substitution or swap apart. */
const isOneEditAway = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;

  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (i === a.length && i === b.length) return true;

  const swapped =
    a.length === b.length &&
    a[i] === b[i + 1] &&
    a[i + 1] === b[i] &&
    a.slice(i + 2) === b.slice(i + 2);

  return (
    swapped ||
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    a.slice(i) === b.slice(i + 1)
  );
};

/** A typo within the first `token.length` letters of a word, e.g. "notifcat". */
const isTypoOf = (word: string, token: string): boolean => {
  if (token.length < 5) return false;

  return (
    isOneEditAway(word.slice(0, token.length), token) ||
    isOneEditAway(word.slice(0, token.length + 1), token) ||
    isOneEditAway(word.slice(0, Math.max(token.length - 1, 0)), token)
  );
};

const scoreWords = (
  text: string,
  token: string,
  { exact, fuzzy, prefix, substring }: Record<string, number>,
): number => {
  if (!text.includes(token)) {
    if (!fuzzy) return 0;

    return words(text).some(
      word => isWordAbbreviation(word, token) || isTypoOf(word, token),
    )
      ? fuzzy
      : 0;
  }

  const list = words(text);
  if (list.includes(token)) return exact;
  if (list.some(word => word.startsWith(token))) return prefix;

  return substring;
};

interface PreparedItem {
  context: string;
  description: string;
  keywords: string;
  title: string;
}

const prepare = (item: AdminSearchNavItem): PreparedItem => ({
  context: normalizeAdminSearchText(item.searchText),
  description: normalizeAdminSearchText(item.descriptionText ?? ""),
  keywords: normalizeAdminSearchText(item.keywordText ?? ""),
  title: normalizeAdminSearchText(item.titleText ?? item.title),
});

const scoreToken = (item: PreparedItem, token: string): number =>
  Math.max(
    scoreWords(item.title, token, {
      exact: 120,
      prefix: 100,
      substring: 60,
      fuzzy: 25,
    }),
    scoreWords(item.keywords, token, {
      exact: 70,
      prefix: 55,
      substring: 30,
      fuzzy: 12,
    }),
    // Title, parent and group, in every language - a substring is enough here,
    // so "core" or a parent's name still narrows the list.
    item.context.includes(token) ? 20 : 0,
    scoreWords(item.description, token, {
      exact: 15,
      prefix: 12,
      // Only whole words or word starts: prose is full of incidental fragments.
      substring: 0,
    }),
  );

/**
 * How well one row answers a query; `0` means it does not match.
 *
 * Every word of the query has to land somewhere - a title, a keyword, the
 * parent or group, or the description - in any of the indexed languages. A
 * title beats a keyword beats context beats description, and a short
 * abbreviation ("ntf") or a one-letter typo ("notifcations") still matches a
 * title, just below an exact hit.
 */
export const scoreAdminSearchItem = (
  item: AdminSearchNavItem,
  query: string,
): number => {
  const tokens = adminSearchTokens(query);
  if (!tokens.length) return 1;

  const prepared = prepare(item);
  let score = 0;

  for (const token of tokens) {
    const tokenScore = scoreToken(prepared, token);
    if (!tokenScore) return 0;
    score += tokenScore;
  }

  const phrase = tokens.join(" ");
  if (normalizeAdminSearchText(item.title).startsWith(phrase)) score += 40;

  return score;
};

/** Rows that match `query`, best first; ties keep their navigation order. */
export const rankAdminSearchItems = (
  items: AdminSearchNavItem[],
  query: string,
): AdminSearchNavItem[] => {
  if (!adminSearchTokens(query).length) return items;

  return items
    .map((item, index) => ({
      index,
      item,
      score: scoreAdminSearchItem(item, query),
    }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(entry => entry.item);
};

/**
 * The title, in another installed language, that the query matched when the
 * row's own title did not - so "Role" can say it was found as "Roles".
 */
export const adminSearchMatchedAltTitle = (
  item: AdminSearchNavItem,
  query: string,
): undefined | { locale: string; title: string } => {
  const tokens = adminSearchTokens(query);
  if (!tokens.length || !item.altTitles?.length) return undefined;

  const title = normalizeAdminSearchText(item.title);
  if (tokens.some(token => title.includes(token))) return undefined;

  return item.altTitles.find(alt => {
    const altTitle = normalizeAdminSearchText(alt.title);

    return tokens.some(token => altTitle.includes(token));
  });
};
