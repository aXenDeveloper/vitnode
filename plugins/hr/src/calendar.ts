import type { Settings, Shift } from "./model";
export const dateOf = (d: Date) => d.toISOString().slice(0, 10);
export const add = (day: string, n: number) =>
  dateOf(new Date(Date.parse(day) + n * 86400000));
export const monthOf = (day: string) => day.slice(0, 7);
export const monthOffset = (m: string, n: number) =>
  monthOf(dateOf(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1))));
export const lastDay = (m: string) => add(monthOffset(m, 1) + "-01", -1);
export const range = (m: string) =>
  Array.from({ length: Number(lastDay(m).slice(-2)) }, (_, i) =>
    add(m + "-01", i),
  );
export const weekDay = (day: string) => new Date(day).getUTCDay();
export const before = (day: string, n: number, unit = "days") =>
  unit === "days"
    ? add(day, -n)
    : [
        lastDay(monthOffset(monthOf(day), -n)),
        monthOffset(monthOf(day), -n) + day.slice(7),
      ].sort()[0];
const formatters = new Map<string, Intl.DateTimeFormat>();
export const local = (zone: string, now = new Date()) => {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    if (formatters.size > 8) formatters.clear();
    formatters.set(zone, f);
  }
  return f.format(now).replace(" ", "T");
};
export const cutoff = (m: string, s: Settings) =>
  add(m + "-01", -s.cutoff) + "T" + String(s.hour).padStart(2, "0") + ":00";
export const night = (s: Pick<Shift, "end" | "start">) => s.end < s.start;
export const finish = (s: Shift) => (night(s) ? add(s.date, 1) : s.date);
const minutes = new Map<string, number>();
/** Convert local wall time to UTC minutes, including offset changes on a night shift. */
export const instant = (zone: string, wall: string) => {
  const k = zone + wall;
  const known = minutes.get(k);
  if (known !== undefined) return known;
  const base = Date.parse(wall + "Z");
  let ms = base;
  for (let i = 0; i < 3; i++) {
    const diff = base - Date.parse(local(zone, new Date(ms)) + "Z");
    if (!diff) break;
    ms += diff;
  }
  if (local(zone, new Date(ms)) !== wall) throw new Error("clock");
  if (minutes.size > 20000) minutes.clear();
  minutes.set(k, ms / 60000);
  return ms / 60000;
};
export const interval = (s: Shift, zone: string) =>
  [
    instant(zone, s.date + "T" + s.start),
    instant(zone, finish(s) + "T" + s.end),
  ] as const;
export const lengthOf = (s: Shift, zone: string) => {
  const [a, b] = interval(s, zone);
  return b - a;
};
export const active = (start: string, end: string | null, d: string) =>
  start <= d && (!end || end >= d);
