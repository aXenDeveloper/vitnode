import type { Filters } from "./discovery";

export type CatalogSearch = Omit<Filters, "mine">;

function index(value: unknown, maximum: number) {
  const number =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof number === "number" &&
    Number.isSafeInteger(number) &&
    number > 0 &&
    number <= maximum
    ? number
    : undefined;
}

function term(value: unknown, maximum: number) {
  const text =
    typeof value === "string" || typeof value === "number"
      ? String(value).trim()
      : "";
  return text && text.length <= maximum && !text.includes("\0")
    ? text
    : undefined;
}

// Keep validation out of the question-bank bundle. The route alone selects the member's library.
export function catalogSearch(raw: Record<string, unknown>): CatalogSearch {
  const { sort } = raw;
  return {
    category: index(raw.category, 2147483647),
    language: term(raw.language, 20),
    level: term(raw.level, 200),
    page: index(raw.page, 100000),
    q: term(raw.q, 160),
    sort:
      sort === "recent" ||
      sort === "rated" ||
      sort === "short" ||
      sort === "popular"
        ? sort
        : undefined,
  };
}
