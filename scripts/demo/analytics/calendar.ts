/** UTC days as `YYYY-MM-DD`, and how busy a coffee community is on each. */
import type { DemoStream } from "../lib/random";

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const MINUTE_MS = 60_000;

export const dayOf = (at: Date): string => at.toISOString().slice(0, 10);

export const startOfDay = (day: string): number =>
  Date.parse(`${day}T00:00:00.000Z`);

export const addDays = (day: string, amount: number): string =>
  dayOf(new Date(startOfDay(day) + amount * DAY_MS));

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);

/**
 * Splits `total` over `weights` in whole numbers that add up to exactly
 * `total`: everyone gets their share rounded down, and what is left goes to
 * the largest remainders. Ties go to the earlier entry.
 */
export const allocate = (
  total: number,
  weights: readonly number[],
): number[] => {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error(`Cannot split ${String(total)}: not a whole number.`);
  }
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (total === 0) return weights.map(() => 0);
  if (!(sum > 0)) throw new Error("Cannot split over days without any weight.");

  const shares = weights.map(weight => (total * weight) / sum);
  const result = shares.map(share => Math.floor(share));
  const left = total - result.reduce((acc, value) => acc + value, 0);
  const order = shares
    .map((share, index) => ({ index, rest: share - Math.floor(share) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order.slice(0, left)) {
    result[index] = (result[index] ?? 0) + 1;
  }

  return result;
};

/** Sunday first, like `getUTCDay()`: weekdays are busy, weekends quieter. */
const WEEKDAY = [0.78, 1.08, 1.12, 1.08, 1.02, 0.94, 0.72] as const;

/** Something that draws a crowd on `day` and a little less on the next ones. */
export interface DemoMoment {
  day: string;
  /** How much busier the site gets: 0.5 is half again. */
  lift: number;
}

export interface DemoCalendar {
  /** How busy a day is, around 1. */
  busy: (day: string) => number;
  /** Every day, the first to today. */
  days: string[];
  end: string;
  /** The extra crowd of the moments alone, 1 on an ordinary day. */
  lift: (day: string) => number;
  /** 0 on the first day, 1 today. */
  progress: (day: string) => number;
  start: string;
  /** Share of the day that has passed: 1 except today. */
  elapsed: (day: string) => number;
}

/** The timeline every series of the run shares, from `start` to `now`. */
export const demoCalendar = ({
  moments,
  now,
  start,
  stream,
}: {
  moments: readonly DemoMoment[];
  now: Date;
  start: string;
  stream: DemoStream;
}): DemoCalendar => {
  const end = dayOf(now);
  const length = daysBetween(start, end) + 1;
  const days = Array.from({ length }, (_, index) => addDays(start, index));
  const factors = new Map(
    days.map(day => {
      const weekday = WEEKDAY[new Date(startOfDay(day)).getUTCDay()] ?? 1;
      const mood = stream.between(0.88, 1.12);
      // About one day in 25 almost nobody is around: a holiday, an outage.
      const quiet = stream.chance(0.04) ? stream.between(0.3, 0.5) : 1;

      return [day, weekday * mood * quiet] as const;
    }),
  );
  const lift = (day: string) =>
    moments.reduce((sum, moment) => {
      const age = daysBetween(moment.day, day);

      return age < 0 || age > 6 ? sum : sum + moment.lift * 0.6 ** age;
    }, 1);

  return {
    busy: day => (factors.get(day) ?? 1) * lift(day),
    days,
    elapsed: day =>
      day === end ? (now.getTime() - startOfDay(day)) / DAY_MS : 1,
    end,
    lift,
    progress: day =>
      length <= 1 ? 1 : daysBetween(start, day) / Math.max(1, length - 1),
    start,
  };
};
