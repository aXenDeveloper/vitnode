import type {
  DashboardLayoutItem,
  DashboardWidgetView,
  AdminDashboardWidgetSpan,
} from "../widgets/types";

export type Columns = NonNullable<DashboardLayoutItem["columns"]>;
export const widths = [3, 4, 6, 8, 9, 12] as const;
export const fractions = { 3: "¼", 4: "⅓", 6: "½", 8: "⅔", 9: "¾", 12: "100%" };
export const widthOf = (
  item: Pick<DashboardLayoutItem, "columns" | "span">,
): Columns => item.columns ?? (item.span === 3 ? 12 : item.span === 2 ? 8 : 4);
export const minimum = (span: AdminDashboardWidgetSpan): Columns =>
  span === 1 ? 3 : span === 2 ? 8 : 12;
export const spanOf = (columns: Columns): AdminDashboardWidgetSpan =>
  columns <= 4 ? 1 : columns <= 8 ? 2 : 3;
export const fit = (columns: Columns, min: AdminDashboardWidgetSpan): Columns =>
  columns < minimum(min) ? minimum(min) : columns;

/** Share a row only when both cards fill it, without displacing other widgets. */
export function pairFor(placed: DashboardWidgetView[], index: number) {
  if (index < 0) return;
  const left = placed[index],
    right = placed[index + 1];
  if (
    !left ||
    !right ||
    left.locked ||
    right.locked ||
    widthOf(left) + widthOf(right) !== 12
  )
    return;
  let used = 0;
  for (const widget of placed.slice(0, index)) {
    const width = widthOf(widget);
    used = used + width > 12 ? width % 12 : (used + width) % 12;
  }
  if (used > 0 && used + widthOf(left) <= 12) return;
  return right;
}

export const patterns = {
  balanced: [6, 6, 6, 6],
  alternating: [8, 4, 4, 8],
  featured: [12, 4, 4, 4],
  compact: [3, 3, 3, 3],
} as const satisfies Record<string, readonly Columns[]>;
export type Pattern = keyof typeof patterns;

export const presetWidths = (
  pattern: Pattern,
  placed: DashboardWidgetView[],
) => {
  const sequence = patterns[pattern];
  return placed.map((widget, index) => {
    const width = sequence[index % sequence.length];
    if (widget.locked) return widthOf(widget);
    // Finish a partial row when a preset has more slots than cards. What is
    // left of a row in any of `patterns` is a width of its own.
    let remaining = 12;
    for (let i = 0; i < index % sequence.length; i++) {
      remaining -= sequence[i];
      if (!remaining) remaining = 12;
    }
    return fit(
      index === placed.length - 1 ? (remaining as Columns) : width,
      widget.minSpan,
    );
  });
};
