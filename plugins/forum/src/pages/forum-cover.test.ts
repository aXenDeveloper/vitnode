import { expect, it } from "vitest";

import { forumBranchSummary, type ForumTreeNode } from "./forum-cover";
import { type ForumStats, forumTreeStats } from "./forum-data";

it("keeps the first cover on ties and skips a locked subtree", () => {
  const node = (id: number, children: ForumTreeNode[] = []): ForumTreeNode =>
    ({ id, access: { canRead: id !== 3 }, children }) as ForumTreeNode;
  const stats = new Map<number, ForumStats>();
  for (const id of [1, 2, 3, 4]) {
    stats.set(id, {
      forumId: id,
      topicCount: id,
      commentCount: 1,
      cover: { kind: "youtube", thumbnail: "image", videoId: String(id) },
      latestTopic: null,
      lastPost: null,
    });
  }
  const flat = [
    { id: 2, access: node(2).access },
    { id: 3, access: node(3).access },
  ];
  for (const root of [
    { ...node(1), children: flat },
    node(1, [node(2), node(3, [node(4)])]),
  ]) {
    expect(forumBranchSummary(root, stats)).toMatchObject({
      topics: 3,
      comments: 2,
      cover: { videoId: "1" },
    });
  }
});

it("keeps the cover date independent of the last post without sending the newest topic", () => {
  const latestTopic = {
    id: 8,
    publishedAt: "2026-03-01",
    slug: "new",
    title: "New",
  };
  const lastPost = {
    author: null,
    authorAttribution: null,
    commentSlug: "comment",
    publishedAt: "2026-03-02",
    topic: { id: 1, slug: "old", title: "Old" },
  };
  const stats = {
    commentCount: 1,
    cover: null,
    forumId: 7,
    lastPost,
    latestTopic,
    topicCount: 2,
  };
  expect(forumTreeStats(stats).latestTopic).toBeNull();
  const withCover = forumTreeStats({
    ...stats,
    cover: { kind: "youtube", thumbnail: "image", videoId: "8" },
  });
  expect(withCover.latestTopic).toEqual({
    publishedAt: latestTopic.publishedAt,
  });
  expect(withCover.lastPost).toEqual(lastPost);
  expect(stats.latestTopic.title).toBe("New");
});
