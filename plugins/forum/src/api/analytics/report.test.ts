import { medianValue } from "@vitnode/api/analytics";
import { describe, it, expect } from "vitest";

import { questionMetrics } from "./report";
describe("forum quality", () => {
  const stats = {
    answerable: 0,
    answered: 0,
    bins: [],
    median: null,
    old: 0,
    solved: 0,
    topics: 0,
    unanswered: 0,
  };

  it.each([
    ["no topics", stats, 0, null],
    ["only fresh topics", { ...stats, topics: 2 }, null, "immature"],
    ["old ones", { ...stats, old: 3, topics: 4, unanswered: 2 }, 2, null],
  ] as const)("counts unanswered topics of %s", (_label, of, value, reason) => {
    expect(questionMetrics(of).unanswered_24h).toMatchObject({ reason, value });
  });

  it("has no solved rate where answers cannot be accepted", () => {
    expect(questionMetrics({ ...stats, topics: 5 }).solved_rate).toMatchObject({
      reason: "no_eligible",
      value: null,
    });
  });

  it("has no median of nothing", () => {
    expect(medianValue(null, 0)).toMatchObject({
      reason: "no_eligible",
      value: null,
    });
  });
});
