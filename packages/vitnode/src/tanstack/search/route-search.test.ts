import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { emptyStream, streamParams } from "./activity-filter";
import { discoverFeedQueryKey } from "./discover";
import { feedQueryKey, feedQueryOptions } from "./feed";
import {
  canonicalSearchTags,
  normalizeSearchRouteSearch,
  searchRouteFeedParams,
} from "./route-search";

const paramsFor = (input: Record<string, unknown>) =>
  searchRouteFeedParams(normalizeSearchRouteSearch(input));

const hashOf = (input: Record<string, unknown>) =>
  hashKey(feedQueryKey({ locale: "en", params: paramsFor(input) }));

describe("the route schema reads a term out of the URL", () => {
  it("ignores every other parameter in the query string", () => {
    // The sort and the type filters are controls, not URL state - see
    // `route-search.ts`. A stray `?sort=` must not become one by accident.
    expect(
      normalizeSearchRouteSearch({
        search: "hono",
        sort: "oldest",
        types: "blog_post",
      }),
    ).toEqual({ search: "hono" });
  });
});

describe("a malformed query string renders the page anyway", () => {
  it("returns an absent key rather than an explicit undefined", () => {
    // So the router has nothing to write back into the URL, and
    // `/search?search=%20` settles as `/search`.
    expect(Object.keys(normalizeSearchRouteSearch({ search: " " }))).toEqual(
      [],
    );
  });

  it("never throws, whatever it is handed", () => {
    for (const input of [
      {},
      { search: [] },
      { search: [[]] },
      { search: Number.NaN },
      { search: Symbol("hono") },
      { other: "ignored" },
    ]) {
      expect(() =>
        normalizeSearchRouteSearch(input as Record<string, unknown>),
      ).not.toThrow();
    }
  });
});

describe("the feed the route asks for", () => {
  it("keeps the larger search timeline separate from activity cards", () => {
    expect(hashOf({})).not.toBe(hashKey(discoverFeedQueryKey("en")));
  });

  it.each(["", "12"])("warms the stream read by viewer %s", viewer => {
    const params = streamParams(emptyStream, viewer, 0);
    const key = feedQueryKey({ locale: "en", params });

    expect(hashKey(key)).toBe(hashKey(discoverFeedQueryKey("en", viewer)));
    expect(hashKey(key)).not.toBe(hashKey(discoverFeedQueryKey("en", "7")));
  });
});

describe("the loader and the component read one query definition", () => {
  it("names the same cache entry from the same parameters", () => {
    // A mismatch with the key `SearchFeedContent` reads would refetch page one
    // in the browser and flicker back to a skeleton.
    const params = paramsFor({ search: "hono" });

    expect(hashKey(feedQueryOptions({ locale: "en", params }).queryKey)).toBe(
      hashKey(feedQueryKey({ locale: "en", params })),
    );
  });

  it("starts every feed from no cursor", () => {
    // `null`, spelled as the absence of a cursor: the API's schema rejects
    // `cursor=` outright, so an empty one would 400 the first page of a visit.
    expect(
      feedQueryOptions({ locale: "en", params: paramsFor({}) })
        .initialPageParam,
    ).toBeNull();
  });

  it("passes no initialData, because the loader warmed the entry", () => {
    // Two copies of page one - one in the cache, one in the options - can
    // disagree. The loader's copy is the only one.
    expect(
      feedQueryOptions({ locale: "en", params: paramsFor({ search: "hono" }) })
        .initialData,
    ).toBeUndefined();
  });
});

describe("tags in a shared search link", () => {
  it("keeps them, lowercased and without repeats, in the order given", () => {
    expect(
      normalizeSearchRouteSearch({ tags: "PostgreSQL,performance,postgresql" }),
    ).toEqual({ tags: "postgresql,performance" });
  });

  it("keeps a malformed slug so the API can refuse it instead of broadening", () => {
    expect(normalizeSearchRouteSearch({ tags: "espresso,bad slug!" })).toEqual({
      tags: "espresso,bad slug!",
    });
  });

  it("puts them in the feed parameters and the cache key", () => {
    expect(paramsFor({ search: "grind", tags: "espresso,grinders" })).toEqual(
      expect.objectContaining({ search: "grind", tags: "espresso,grinders" }),
    );
    expect(hashOf({ tags: "espresso" })).not.toBe(
      hashOf({ tags: "espresso,grinders" }),
    );
    expect(hashOf({ search: "grind" })).toBe(
      hashOf({ search: "grind", tags: "" }),
    );
  });
});

describe("canonicalSearchTags", () => {
  const page = (slugs: string[], missingTags: string[] = []) => ({
    missingTags,
    tags: slugs.map(slug => ({ slug })),
  });

  it.each([
    ["an alias", page(["pour-over"]), "pourover", "pour-over"],
    [
      "a merged tag named twice",
      page(["pour-over"]),
      "pourover,pour-over",
      "pour-over",
    ],
    [
      "current slugs",
      page(["espresso", "grinders"]),
      "espresso,grinders",
      undefined,
    ],
    ["a missing tag", page(["espresso"], ["nope"]), "espresso,nope", undefined],
    ["no tag filter", page([]), undefined, undefined],
  ])("%s redirects to %j", (_name, answered, requested, expected) => {
    expect(canonicalSearchTags(answered, requested)).toBe(expected);
  });
});
