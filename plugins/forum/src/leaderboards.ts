import { type ForumFeedTopWindow, isForumFeedTopWindow } from "./feed-sorts";

export const metrics = ["solutions", "points", "topics"] as const;
export type Metric = (typeof metrics)[number];
export interface Board {
  metric: Metric;
  period: ForumFeedTopWindow;
}
export const leaderboardSearch = (input: Record<string, unknown>): Board => ({
  metric: metrics.find(m => m === input.metric) ?? "solutions",
  period: isForumFeedTopWindow(input.period) ? input.period : "week",
});

export const leaderboardHref = ({ metric, period }: Board) =>
  `/leaderboards?metric=${metric}&period=${period}`;

/** Competition ranking. A tie for first leaves the next member in third place. */
export const ranked = <T extends { score: number }>(members: readonly T[]) => {
  let rank = 0;
  return members.map((member, i) => {
    if (member.score !== members[i - 1]?.score) rank = i + 1;
    return { ...member, rank };
  });
};
