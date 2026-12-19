import type { ContentBookmarkPosition } from "./bookmarks";

/** Bookmarks read per round of one page; denied ones are skipped. */
export const CONTENT_BOOKMARK_SCAN_BATCH = 50;

/**
 * Rounds one page may read before it answers with what it has. Bounds a page
 * to `CONTENT_BOOKMARK_SCAN_BATCH * CONTENT_BOOKMARK_SCAN_ROUNDS` rows even
 * when most saves are now unreadable; the cursor then continues after the
 * last row inspected.
 */
export const CONTENT_BOOKMARK_SCAN_ROUNDS = 3;

/**
 * Builds one page of the member's Bookmarks from rows in list order, keeping
 * only the rows `resolve` turns into a card. Reads at most `rounds` batches of
 * `batch` rows, so a list where most saves are now unreadable still answers
 * quickly: a short, or even empty, page with `hasNextPage` and a position
 * after the last row inspected. Never counts what it skipped. Server-only.
 *
 * @param read The next `limit` rows after `after` (exclusive), newest first.
 * @param resolve The cards of one batch, keyed by `contentTypeId:itemId`;
 * one call per batch, so a page never reads records one by one.
 */
export const collectContentBookmarkPage = async <
  TRow extends ContentBookmarkPosition,
  TCard,
>({
  after,
  batch = CONTENT_BOOKMARK_SCAN_BATCH,
  first,
  read,
  resolve,
  rounds = CONTENT_BOOKMARK_SCAN_ROUNDS,
}: {
  after: ContentBookmarkPosition | null;
  batch?: number;
  first: number;
  read: (
    after: ContentBookmarkPosition | null,
    limit: number,
  ) => Promise<TRow[]>;
  resolve: (rows: TRow[]) => Promise<Map<string, TCard>>;
  rounds?: number;
}): Promise<{
  cards: TCard[];
  /** Where the next page starts; `null` once nothing is left. */
  next: ContentBookmarkPosition | null;
}> => {
  const cards: TCard[] = [];
  let position = after;
  let exhausted = false;
  let full = false;

  for (let round = 0; round < rounds && !full && !exhausted; round++) {
    const rows = await read(position, batch);
    exhausted = rows.length < batch;
    const resolved = await resolve(rows);
    for (const [index, row] of rows.entries()) {
      position = {
        contentTypeId: row.contentTypeId,
        createdAt: row.createdAt,
        itemId: row.itemId,
      };
      const card = resolved.get(`${row.contentTypeId}:${row.itemId}`);
      if (card !== undefined) cards.push(card);
      if (cards.length === first) {
        full = true;
        // Rows left in this batch are read again by the next page.
        if (index < rows.length - 1) exhausted = false;
        break;
      }
    }
  }

  return { cards, next: exhausted ? null : position };
};
