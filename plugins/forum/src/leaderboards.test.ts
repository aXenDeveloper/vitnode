import { core_content_containers } from "@vitnode/api/database/content-containers";
import { describe, it, expect } from "vitest";

import { ranked, leaderboardSearch, leaderboardHref } from "./leaderboards";
import { createForumSite, OLD, USER } from "./tests/forum-site";

describe("Forum rankings", () => {
  it("ties share a place, and the next place accounts for all previous members", () => {
    const entries = [
      { score: 5, id: 1 },
      { score: 5, id: 2 },
      { score: 3, id: 3 },
      { score: 1, id: 4 },
      { score: 1, id: 5 },
    ];
    expect(ranked(entries).map(m => m.rank)).toEqual([1, 1, 3, 4, 4]);
    expect(ranked([])).toEqual([]);
  });
  it("keeps a valid ranking in shared links and drops unsupported filters", () => {
    expect(
      leaderboardHref(leaderboardSearch({ metric: "points", period: "month" })),
    ).toBe("/leaderboards?metric=points&period=month");
    expect(leaderboardSearch({ metric: "users", period: "-30" })).toEqual({
      metric: "solutions",
      period: "week",
    });
  });
  it("omits unpublished topics from member totals", async () => {
    const site = createForumSite();
    await site.importTopic();
    await site.importTopic({ state: { createdAt: OLD } });
    const res = await site.request(
      "GET",
      "/@vitnode/forum/forum/leaderboards?metric=topics&period=all",
    );
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body as unknown as string)).toEqual([
      expect.objectContaining({ id: USER.STARTER, score: 1, rank: 1 }),
    ]);
  });
  it("has no solvers when all forums disable best answers", async () => {
    const site = createForumSite();
    await site.script(async c => {
      await c
        .get("db")
        .update(core_content_containers)
        .set({ metadata: { solutions: "disabled" } });
    });
    const res = await site.request(
      "GET",
      "/@vitnode/forum/forum/leaderboards?metric=solutions&period=week",
    );
    expect(res.status).toBe(200);
    expect(res.body).toBe("[]");
  });
  it("does not accept an arbitrary scoring criterion or period over HTTP", async () => {
    const site = createForumSite();
    for (const query of [
      "metric=private&period=week",
      "metric=topics&period=invalid",
    ]) {
      const res = await site.request(
        "GET",
        "/@vitnode/forum/forum/leaderboards?" + query,
      );
      expect(res.status).toBe(400);
    }
  });
});
