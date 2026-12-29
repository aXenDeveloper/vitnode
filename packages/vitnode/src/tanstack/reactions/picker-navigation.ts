/** Move within a column of the wrapping tray, clamping an incomplete last row. */
export const adjacentReactionRow = (
  index: number,
  count: number,
  columns: number,
  direction: "down" | "up",
) => {
  if (columns <= 0 || columns >= count) return index;

  const row = Math.floor(index / columns);
  const rows = Math.ceil(count / columns);
  const nextRow = (row + (direction === "down" ? 1 : -1) + rows) % rows;

  return Math.min(nextRow * columns + (index % columns), count - 1);
};
