import { expect, it } from "vitest";

import { matchSimilarTopics, similarTopicTerms } from "./similar-terms";

it("keeps the first linked title in rank order and promotes more shared words", () => {
  const terms = similarTopicTerms("How to grind café coffee?");
  const results = matchSimilarTopics(
    [
      { title: "CAFÉ", url: null },
      { title: "Coffee beans", url: "/beans" },
      { title: " Cafe\u0301 ", url: "/cafe" },
      { title: "Café", url: "/duplicate" },
      { title: "COFFEE grinder", url: "/grinder" },
      { title: "Text only", url: "/text" },
    ].map((row, id) => ({ ...row, forumId: null, id: String(id) })),
    terms,
  );
  expect(
    results.map(({ matched, title, url }) => ({ matched, title, url })),
  ).toEqual([
    { title: "COFFEE grinder", url: "/grinder", matched: ["grind", "coffee"] },
    { title: "Coffee beans", url: "/beans", matched: ["coffee"] },
    { title: " Cafe\u0301 ", url: "/cafe", matched: ["café"] },
  ]);
});
