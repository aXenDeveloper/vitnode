/**
 * How many empty cells an area draws after the widgets it already holds: one per
 * column when empty, enough to finish the row when part-filled, none when the
 * zone is full.
 */
export const areaOpenSlots = ({
  children,
  columns,
  full,
}: {
  children: number;
  columns: number;
  full: boolean;
}): number => {
  if (children === 0) return columns;
  if (full) return 0;

  return (columns - (children % columns)) % columns;
};
