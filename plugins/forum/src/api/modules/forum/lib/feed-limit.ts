import { FORUM_FEED_MAX_PAGES, FORUM_FEED_PAGE_SIZE } from "@/feed-sorts";

/**
 * One extra row answers hasNextPage on the landing page. Keep one shared,
 * deeper ranking for all further pages and for mixed-access feeds, where
 * filtering out unreadable forums may drop any number of rows.
 */
export const feedRankingLimit = (
  page: number,
  forumIds: null | readonly number[],
  readable: null | ReadonlySet<number>,
): number =>
  page === 1 && (readable === null || forumIds?.every(id => readable.has(id)))
    ? FORUM_FEED_PAGE_SIZE + 1
    : FORUM_FEED_MAX_PAGES * FORUM_FEED_PAGE_SIZE;
