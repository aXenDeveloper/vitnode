import { expect, it } from "vitest";

import { searchFeedQuery } from "@/views/search/search-feed-query";

import { emptyStream, savedStreams, streamParams } from "./activity-filter";

it("recomputes relative dates and keeps member cache keys separate", () => {
  const params = streamParams(
    { ...emptyStream, scope: "recent" },
    "12",
    7 * 86400000,
  );
  expect(params.from).toBe(new Date(0).toISOString());
  expect(params.viewer).toBe("12");
  expect(params.scope).toBeUndefined();
});

it("rejects malformed or oversized local collections", () => {
  expect(savedStreams.safeParse({ preferred: "", items: [null] }).success).toBe(
    false,
  );
  expect(
    savedStreams.safeParse({
      preferred: "",
      items: Array.from({ length: 21 }, () => emptyStream),
    }).success,
  ).toBe(false);
});

it.each(["", "12"])("keeps viewer %s local on the first page", viewer => {
  const params = streamParams(emptyStream, viewer, 0);
  expect(searchFeedQuery({ cursor: null, locale: "en", params })).toEqual({
    first: "20",
    lang: "en",
    previews: "true",
    sort: "newest",
  });
});
