const pad = (part: number) => String(part).padStart(2, "0");

/** A date as `datetime-local` inputs write it, in the browser's time zone. */
export const toLocalInput = (date: Date): string =>
  `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** `90` as `01:30`, minutes after midnight. */
export const toClock = (minutes: number): string =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** `01:30` as `90`, or `null` for anything else. */
export const fromClock = (clock: string | undefined): null | number => {
  const match = /^(\d{2}):(\d{2})$/.exec(clock ?? "");
  if (!match) return null;

  return Number(match[1]) * 60 + Number(match[2]);
};

/** Minutes the quick mutes last. */
export const MUTE_MINUTES = [15, 60, 480, 1440] as const;

/** The time `minutes` from now, as the API takes it. */
export const inMinutes = (minutes: number): string =>
  new Date(Date.now() + minutes * 60_000).toISOString();

/** Whether an ISO time is still ahead. */
export const isAhead = (iso: null | string): iso is string =>
  iso !== null && new Date(iso).getTime() > Date.now();
