/**
 * How a topic feed is ordered - the forum home and every forum page.
 *
 * - `hot`: engagement (points from reactions plus comments, and a little for
 *   views) on a log scale, with newer topics ahead, so a busy topic from this
 *   morning beats a busier one from last month.
 * - `new`: newest first.
 * - `active`: the latest comment (or the topic itself) first.
 * - `top`: the most points from reactions within {@link ForumFeedTopWindow}.
 * - `views`: the most viewed within {@link ForumFeedTopWindow}.
 */
export const FORUM_FEED_SORTS = [
  "hot",
  "new",
  "active",
  "top",
  "views",
] as const;

export type ForumFeedSort = (typeof FORUM_FEED_SORTS)[number];

export const FORUM_FEED_DEFAULT_SORT: ForumFeedSort = "hot";

/** How far back `top` and `views` look, by publication time. */
export const FORUM_FEED_TOP_WINDOWS = [
  "day",
  "week",
  "month",
  "year",
  "all",
] as const;

export type ForumFeedTopWindow = (typeof FORUM_FEED_TOP_WINDOWS)[number];

export const FORUM_FEED_DEFAULT_TOP_WINDOW: ForumFeedTopWindow = "week";

export const FORUM_FEED_PAGE_SIZE = 25;

/**
 * A feed ranks at most this many pages of topics. Past it, readers reach older
 * topics through search or the `new` sort of a single forum.
 */
export const FORUM_FEED_MAX_PAGES = 40;

export const isForumFeedSort = (value: unknown): value is ForumFeedSort =>
  typeof value === "string" &&
  (FORUM_FEED_SORTS as readonly string[]).includes(value);

export const isForumFeedTopWindow = (
  value: unknown,
): value is ForumFeedTopWindow =>
  typeof value === "string" &&
  (FORUM_FEED_TOP_WINDOWS as readonly string[]).includes(value);

/** Whether a sort looks back over a {@link ForumFeedTopWindow}: `top` and `views`. */
export const isWindowedForumFeedSort = (
  sort: ForumFeedSort | undefined,
): boolean => sort === "top" || sort === "views";

/**
 * Which topics a feed lists by their solution, applied before ranking,
 * paging and counts, and independent of the sort and its time window.
 *
 * - `all`: every topic.
 * - `solved`: topics whose solution is public now.
 * - `unsolved`: topics without one, in forums that take solutions.
 *
 * Forums with solutions off are in neither `solved` nor `unsolved`.
 */
export const FORUM_FEED_SOLUTION_FILTERS = [
  "all",
  "solved",
  "unsolved",
] as const;

export type ForumFeedSolutionFilter =
  (typeof FORUM_FEED_SOLUTION_FILTERS)[number];

export const FORUM_FEED_DEFAULT_SOLUTION_FILTER: ForumFeedSolutionFilter =
  "all";

export const isForumFeedSolutionFilter = (
  value: unknown,
): value is ForumFeedSolutionFilter =>
  typeof value === "string" &&
  (FORUM_FEED_SOLUTION_FILTERS as readonly string[]).includes(value);
