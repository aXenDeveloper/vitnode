const EMPTY_COLUMN_OFFSET = 48;

export interface ColumnSlots {
  /** The slot a card whose top edge is at `y` falls into. */
  indexAt: (y: number) => number;
  /** Where each slot starts, one more than the column has other cards. */
  tops: number[];
}

/**
 * The spots in a column a dragged card can take, in viewport pixels, as if the
 * card and its drop slot weren't there. Reads layout offsets rather than
 * painted boxes, so cards that are still sliding don't move the targets.
 */
export const columnSlots = (
  column: HTMLElement,
  draggedId: number,
): ColumnSlots => {
  const list = column.querySelector("ul");
  if (list === null) {
    return {
      indexAt: () => 0,
      tops: [column.getBoundingClientRect().top + EMPTY_COLUMN_OFFSET],
    };
  }

  const origin = list.getBoundingClientRect().top - list.offsetTop;
  const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
  const items = [
    ...list.querySelectorAll<HTMLElement>(
      "[data-report-card], [data-board-slot]",
    ),
  ];
  const isHole = (item: HTMLElement) =>
    item.dataset.reportCard === undefined ||
    item.dataset.reportCard === String(draggedId);
  const hole = items.find(isHole);
  const cards = items
    .filter(item => !isHole(item))
    .map(item => {
      const isAfterHole = hole !== undefined && item.offsetTop > hole.offsetTop;
      const top =
        origin + item.offsetTop - (isAfterHole ? hole.offsetHeight + gap : 0);

      return { height: item.offsetHeight, top };
    })
    .sort((left, right) => left.top - right.top);
  const last = cards.at(-1);

  return {
    indexAt: y =>
      cards.filter(({ height, top }) => y > top + height / 2).length,
    tops: [
      ...cards.map(({ top }) => top),
      last ? last.top + last.height + gap : origin + list.offsetTop,
    ],
  };
};
