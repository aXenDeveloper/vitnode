const KEYS = ["first", "forum", "order", "orderBy", "page", "search"] as const;

/** The table's place in the URL, as the shared data table writes it. */
export type PrefixesSearch = Partial<Record<(typeof KEYS)[number], string>>;

export const prefixesSearch = (
  input: Record<string, unknown>,
): PrefixesSearch => {
  const search: PrefixesSearch = {};
  for (const key of KEYS) {
    const value = input[key];
    if (typeof value === "string" && value !== "") search[key] = value;
    else if (typeof value === "number") search[key] = String(value);
  }

  return search;
};

export const prefixesSearchParams = (search: PrefixesSearch) =>
  new URLSearchParams(Object.entries(search));

export const prefixesSearchFrom = (nextSearch: string): PrefixesSearch =>
  prefixesSearch(Object.fromEntries(new URLSearchParams(nextSearch)));

const positive = (raw: string | undefined, max: number) => {
  const value = Number(raw);

  return Number.isInteger(value) && value > 0 && value <= max
    ? value
    : undefined;
};

/** The forums in the URL's `1,2,3`, without what isn't an id. */
const forumIdsOf = (raw: string | undefined) => {
  const ids = raw?.split(",").filter(id => positive(id, 1e15 - 1)) ?? [];

  return ids.length > 0 ? ids.map(Number).join(",") : undefined;
};

const ORDER_COLUMNS = ["name", "topics", "updatedAt"] as const;

/** The page the URL asks for, last updated first. */
export const prefixesQueryOf = (search: PrefixesSearch) => ({
  forumIds: forumIdsOf(search.forum),
  order: search.order === "asc" ? ("asc" as const) : ("desc" as const),
  orderBy:
    ORDER_COLUMNS.find(column => column === search.orderBy) ?? "updatedAt",
  page: positive(search.page, 100_000) ?? 1,
  pageSize: positive(search.first, 100) ?? 10,
  search: search.search?.trim() === "" ? undefined : search.search?.trim(),
});

export type PrefixesQuery = ReturnType<typeof prefixesQueryOf>;
