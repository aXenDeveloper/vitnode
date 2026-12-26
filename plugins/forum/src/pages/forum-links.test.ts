import { describe, expect, it } from "vitest";

import { feedHref, forumHref, forumSearch } from "./forum-links";
import { feedInfiniteQueryOptions } from "./forum-queries";

describe("the feed's solution filter in the URL", () => {
  it.each([
    [{ solution: "solved" }, { solution: "solved" }],
    [
      { solution: "unsolved", sort: "top", t: "month" },
      { solution: "unsolved", sort: "top", t: "month" },
    ],
    // `all` is the default and stays out of the URL; anything else is dropped.
    [{ solution: "all" }, {}],
    [{ solution: "answered" }, {}],
  ])("reads %j as %j", (input, search) => {
    expect(forumSearch(input)).toEqual(search);
  });

  it("writes it beside the sort and window", () => {
    expect(feedHref({ solution: "solved", sort: "top", t: "month" })).toBe(
      "/forum?sort=top&t=month&solution=solved",
    );
    expect(forumHref("espresso", { solution: "unsolved", page: 2 })).toBe(
      "/forum/espresso?solution=unsolved&page=2",
    );
  });

  it("keys each subset as its own feed", () => {
    const key = (solution?: "solved" | "unsolved") =>
      JSON.stringify(
        feedInfiniteQueryOptions({ forumId: 5, solution }).queryKey,
      );

    expect(new Set([key("solved"), key("unsolved"), key()]).size).toBe(3);
  });
});

describe("the forum’s independent prefix filter", () => {
  it("keeps punctuation and coexists with the solution filter", () => {
    const search = forumSearch({ prefix: "  Q&A  ", solution: "solved" });
    expect(forumHref("help", search)).toBe(
      "/forum/help?prefix=Q%26A&solution=solved",
    );
    expect(forumSearch({ prefix: "X".repeat(33) })).toEqual({});
    expect(feedInfiniteQueryOptions(search).queryKey).not.toEqual(
      feedInfiniteQueryOptions({ solution: "solved" }).queryKey,
    );
  });
});
