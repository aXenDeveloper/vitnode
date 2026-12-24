import type { DateRangeCompare, DateRangeValue } from "./date-range-picker";

export const startOfMonth = (date: Date, offset = 0) =>
  new Date(date.getFullYear(), date.getMonth() + offset, 1);

const shiftDay = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Count calendar days, including both endpoints, even across a DST change.
export const dayCount = ({ from, to }: DateRangeValue) =>
  (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
    Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
    86_400_000 +
  1;

const previousYear = (date: Date) => {
  const year = date.getFullYear() - 1;
  const month = date.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(lastDay, date.getDate()));
};

export const comparisonRange = (
  range: DateRangeValue,
  mode: DateRangeCompare,
) => {
  if (mode === "off") return null;
  if (mode === "year") {
    return { from: previousYear(range.from), to: previousYear(range.to) };
  }
  return {
    from: shiftDay(range.from, -dayCount(range)),
    to: shiftDay(range.from, -1),
  };
};

const lastDays = (count: number) => (today: Date) => ({
  from: shiftDay(today, 1 - count),
  to: today,
});

export const quickRanges = {
  today: lastDays(1),
  yesterday: (today: Date) => {
    const yesterday = shiftDay(today, -1);
    return { from: yesterday, to: yesterday };
  },
  last_7_days: lastDays(7),
  last_30_days: lastDays(30),
  last_90_days: lastDays(90),
  this_month: (today: Date) => ({ from: startOfMonth(today), to: today }),
  last_month: (today: Date) => ({
    from: startOfMonth(today, -1),
    to: shiftDay(startOfMonth(today), -1),
  }),
  this_quarter: (today: Date) => ({
    from: startOfMonth(today, -(today.getMonth() % 3)),
    to: today,
  }),
  year_to_date: (today: Date) => ({
    from: new Date(today.getFullYear(), 0, 1),
    to: today,
  }),
};
