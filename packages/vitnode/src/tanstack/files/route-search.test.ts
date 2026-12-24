import { hashKey, QueryClient } from "@tanstack/react-query";
import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import type { MyFilesPage } from "@/views/files/my-files-query";

import {
  DEFAULT_TABLE_PAGE_SIZE,
  toggleTableOrder,
} from "@/components/table/url-state";

import { invalidateMyFiles, myFilesQuery } from "./query";
import {
  myFilesRouteParams,
  myFilesSearchFrom,
  myFilesSearchParams,
  normalizeMyFilesRouteSearch,
} from "./route-search";

const searchFor = (query: string) =>
  normalizeMyFilesRouteSearch(defaultParseSearch(query));

/** The visitor these tests are signed in as, wherever an owner is needed. */
const USER = 10;

/** Another visitor, for the entries that must never be shared with them. */
const OTHER_USER = 20;

/** The cache entry one URL lands in, for one visitor. */
const keyFor = (query: string, userId: number = USER) =>
  hashKey(
    myFilesQuery({ params: myFilesRouteParams(searchFor(query)), userId })
      .queryKey,
  );

describe("the route schema reads a table request out of the URL", () => {
  it("is nothing at all for the page with no query string", () => {
    // Answering `{ first: 10 }` would write `?first=10` into every link the
    // router builds to this page.
    expect(searchFor("")).toEqual({});
  });

  it("takes the six parameters the table writes", () => {
    expect(
      searchFor(
        "search=logo&orderBy=name&order=asc&first=20&cursor=eyJpZCI6MX0",
      ),
    ).toEqual({
      cursor: "eyJpZCI6MX0",
      first: 20,
      order: "asc",
      orderBy: "name",
      search: "logo",
    });
  });

  it("carries no parameter this route does not have", () => {
    expect(searchFor("orderBy=name&tab=2&utm_source=x&__proto__=y")).toEqual({
      orderBy: "name",
    });
  });

  it("spells the default page size as saying nothing", () => {
    expect(searchFor(`first=${DEFAULT_TABLE_PAGE_SIZE}`)).toEqual({});
    expect(searchFor("first=20")).toEqual({ first: 20 });
  });

  it("keeps a backwards page of the default size, which is not the same request", () => {
    // `last` says *which direction*, so it survives at a size `first` would not.
    expect(
      searchFor(`last=${DEFAULT_TABLE_PAGE_SIZE}&cursor=eyJpZCI6MX0`),
    ).toEqual({
      cursor: "eyJpZCI6MX0",
      last: DEFAULT_TABLE_PAGE_SIZE,
    });
  });

  it("reads the numbers the router has already parsed", () => {
    // `validateSearch` gets numbers for `?first=20` and `?search=1`, while the
    // shared normaliser expects strings: `search.trim()` would throw.
    expect(searchFor("first=20&search=1")).toEqual({ first: 20, search: "1" });
  });
});

describe("a query string typed by hand renders the table anyway", () => {
  it.each([
    ["an unknown sort column", "orderBy=password"],
    ["a sort direction that is not one", "order=sideways"],
    ["a page size that is not a number", "first=abc"],
    ["an empty page size", "first="],
    ["a page size of zero", "first=0"],
    ["a negative page size", "first=-5"],
    ["a fractional page size", "first=10.5"],
    ["a cursor that cannot be one", "cursor=%F0%9F%92%A5"],
    ["a search of nothing but blanks", "search=%20%20"],
  ])("renders the default table for %s", (_case, query) => {
    // Neither an error screen nor a 400 from the API: an unrecognised `orderBy`
    // falls back to the list's own default.
    expect(searchFor(query)).toEqual({});
    expect(keyFor(query)).toBe(keyFor(""));
  });

  it("settles rather than drifting when applied to its own output", () => {
    // The schema runs twice on every navigation, so a rule that moved the value
    // on the second pass would drift a step per click.
    for (const query of [
      "",
      "first=10",
      "first=5000",
      "orderBy=name&order=desc",
      "search=%20logo%20",
    ]) {
      const once = searchFor(query);

      expect(normalizeMyFilesRouteSearch(once)).toEqual(once);
    }
  });
});

describe("the request the URL is asking for", () => {
  it("always names a page size, because a request must", () => {
    // Applied here, where the query key can see it, rather than inside the URL.
    expect(myFilesRouteParams(searchFor(""))).toEqual({
      first: String(DEFAULT_TABLE_PAGE_SIZE),
    });
  });

  it("sends the sort the URL asked for", () => {
    expect(myFilesRouteParams(searchFor("orderBy=size&order=asc"))).toEqual({
      first: String(DEFAULT_TABLE_PAGE_SIZE),
      order: "asc",
      orderBy: "size",
    });
  });

  it("ignores whatever else the router merged into the search", () => {
    // The router merges validated search over the raw one, so
    // `Route.useSearch()` still carries the rest of the query string.
    expect(myFilesRouteParams({ orderBy: "name", tab: "2" })).toEqual(
      myFilesRouteParams({ orderBy: "name" }),
    );
  });
});

describe("one URL, one cache entry", () => {
  it("is the same entry for two spellings of the same request", () => {
    expect(keyFor(`first=${DEFAULT_TABLE_PAGE_SIZE}`)).toBe(keyFor(""));
    expect(keyFor("search=logo")).toBe(keyFor("search=%20logo%20"));
    expect(keyFor("orderBy=name&tab=2")).toBe(keyFor("orderBy=name"));
  });

  /**
   * The key contract is asserted by `views/files/my-files-query`; this asserts
   * that this query definition carries the owner through.
   */
  it("gives two visitors two entries for the identical URL", () => {
    for (const query of ["", "orderBy=name&order=asc", "search=logo"]) {
      expect(keyFor(query, USER)).not.toBe(keyFor(query, OTHER_USER));
    }
  });
});

describe("the table changes the URL through the route, not around it", () => {
  /** One control's click: read the URL, rewrite it, hand it back to the route. */
  const afterControl = (
    query: string,
    control: (search: URLSearchParams) => string,
  ) => myFilesSearchFrom(control(myFilesSearchParams(searchFor(query))));

  const defaultOrder = { column: "createdAt", order: "desc" } as const;

  it("hands the controls the validated search and nothing else", () => {
    expect(
      myFilesSearchParams(searchFor("orderBy=name&tab=2")).toString(),
    ).toBe("orderBy=name");
    expect(myFilesSearchParams(searchFor("")).toString()).toBe("");
  });

  it("cannot write a sort column this route does not have", () => {
    // The return leg re-validates, so a control cannot put a column in the URL
    // that the API would 400 on. The direction survives: `order` alone is the
    // default column in that direction.
    expect(
      afterControl("", search =>
        toggleTableOrder(search, { column: "password", defaultOrder }),
      ),
    ).toEqual({ order: "asc" });
  });

  it("survives a full round trip unchanged when nothing was clicked", () => {
    for (const query of [
      "",
      "first=20",
      "orderBy=name&order=desc",
      "search=logo&cursor=eyJpZCI6MX0",
    ]) {
      const search = searchFor(query);

      expect(myFilesSearchFrom(myFilesSearchParams(search).toString())).toEqual(
        search,
      );
    }
  });
});

/**
 * A page of no files. The tests assert which entries a delete invalidates, so
 * the contents do not matter.
 */
const emptyPage = (): MyFilesPage => ({
  edges: [],
  pageInfo: {
    count: 0,
    currentPage: null,
    pageSize: 10,
    totalPages: 0,
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    totalCount: 0,
  },
});

describe("a delete makes the visitor's files stale, and only those", () => {
  const seed = () => {
    const queryClient = new QueryClient();
    const firstPage = myFilesQuery({
      params: myFilesRouteParams(searchFor("")),
      userId: USER,
    });
    const sorted = myFilesQuery({
      params: myFilesRouteParams(searchFor("orderBy=name&order=asc")),
      userId: USER,
    });
    // A partition left behind by a visitor who signed out on this browser.
    const otherVisitor = myFilesQuery({
      params: myFilesRouteParams(searchFor("")),
      userId: OTHER_USER,
    });
    const session = ["vitnode", "session"] as const;

    queryClient.setQueryData(firstPage.queryKey, emptyPage());
    queryClient.setQueryData(sorted.queryKey, emptyPage());
    queryClient.setQueryData(otherVisitor.queryKey, emptyPage());
    queryClient.setQueryData(session, { user: { id: USER } });

    return { firstPage, otherVisitor, queryClient, session, sorted };
  };

  const isStale = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
    queryClient.getQueryState(queryKey)?.isInvalidated === true;

  it("marks every page, sort and search of the list, not just the one on screen", () => {
    // A delete shifts the rows of every other page too.
    const { firstPage, queryClient, sorted } = seed();

    void invalidateMyFiles(queryClient, USER);

    expect(isStale(queryClient, firstPage.queryKey)).toBe(true);
    expect(isStale(queryClient, sorted.queryKey)).toBe(true);
  });

  it("leaves a previous visitor's partition untouched", () => {
    // `['files','user',10]` is not a prefix of `['files','user',20,...]`.
    const { otherVisitor, queryClient } = seed();

    void invalidateMyFiles(queryClient, USER);

    expect(isStale(queryClient, otherVisitor.queryKey)).toBe(false);
  });

  it("leaves everything else in the cache alone", () => {
    const { queryClient, session } = seed();

    void invalidateMyFiles(queryClient, USER);

    expect(isStale(queryClient, session)).toBe(false);
  });

  it("keeps the rows on screen while the fresh ones are fetched", () => {
    // Invalidating rather than removing, so the table is not blanked under a
    // dialog that is still open.
    const { firstPage, queryClient } = seed();

    void invalidateMyFiles(queryClient, USER);

    expect(queryClient.getQueryData(firstPage.queryKey)).toBeDefined();
  });
});
