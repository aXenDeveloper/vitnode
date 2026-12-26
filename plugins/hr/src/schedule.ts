import type { Impact, Leave, Month, Person, Shift, State, Ward } from "./model";

import {
  active,
  add,
  finish,
  instant,
  interval,
  lengthOf,
  monthOf,
  night,
  range,
  weekDay,
} from "./calendar";

export const approved = (l: Leave) =>
  l.status === "approved" || l.status === "cancel";
export const involved = (l: Leave, s: Shift) =>
  l.person === s.person && active(l.start, l.end, s.date);
export const absent = (leaves: Leave[], s: Shift) =>
  leaves.some(l => approved(l) && involved(l, s));
export const hasSkill = (p: Person, s: Shift) =>
  !!s.skill &&
  p.skills.some(k => k.name === s.skill && (!k.until || k.until >= finish(s)));
export const isOnSite = (s: Shift) => !s.place || s.place === "site";
export const planned = (month: Month, ward: string) => [
  ...month.draft.filter(s => s.ward === ward),
  ...month.live.filter(s => s.ward !== ward),
];
export const allLive = (s: State) =>
  Object.values(s.months).flatMap(m => m.live);
export const working = (s: State) =>
  allLive(s).filter(a => !absent(s.leaves, a));
export const fits = (
  p: Person,
  slot: Shift,
  others: Shift[],
  leaves: Leave[],
  zone: string,
) => {
  if (
    !p.wards.includes(slot.ward) ||
    !active(p.start, p.end, slot.date) ||
    !active(p.start, p.end, finish(slot)) ||
    (p.allowed.length && !p.allowed.includes(slot.code)) ||
    absent(leaves, slot)
  )
    return false;
  const [a, b] = interval(slot, zone);
  let used = b - a;
  for (const other of others) {
    if (other.person !== p.id || other.id === slot.id) continue;
    const [c, d] = interval(other, zone);
    if (a < d + p.rest && b > c - p.rest) return false;
    if (monthOf(other.date) === monthOf(slot.date)) used += d - c;
  }
  if (used > p.cap * 60) return false;
  if (!p.weekly) return true;
  const first = add(slot.date, -((weekDay(slot.date) + 6) % 7));
  for (const day of night(slot) && weekDay(slot.date) === 0
    ? [first, add(first, 7)]
    : [first]) {
    const start = instant(zone, day + "T00:00"),
      end = instant(zone, add(day, 7) + "T00:00");
    const ordered = [
      ...others.filter(o => o.person === p.id && o.id !== slot.id),
      slot,
    ]
      .map(o => interval(o, zone))
      .filter(([x, y]) => x < end && y > start)
      .sort(([x], [y]) => x - y);
    let since = start,
      best = 0;
    for (const [x, y] of ordered) {
      best = Math.max(best, x - since);
      since = Math.max(since, y);
    }
    if (Math.max(best, end - since) < p.weekly * 60) return false;
  }
  return true;
};
export const duty = (
  ward: Ward,
  date: string,
  code: string,
  person: string,
): Shift => {
  const template = ward.shifts.find(s => s.code === code);
  if (!template) throw new Error("missing");
  return { ...template, id: crypto.randomUUID(), ward: ward.id, date, person };
};
export const required = (ward: Ward, date: string) =>
  ward.shifts.filter(
    s =>
      s.weekdays.includes(weekDay(date)) &&
      !(ward.holidays.includes(date) && s.remote),
  );
/** Count people and qualifications over every subinterval of a required shift. */
export const coverage = (
  slot: Shift,
  staff: Person[],
  shifts: Shift[],
  zone: string,
) => {
  const [a, b] = interval(slot, zone);
  const segments = shifts
    .filter(o => o.ward === slot.ward && isOnSite(o) && o.code === slot.code)
    .map(o => ({ o, time: interval(o, zone) }))
    .filter(({ time: [x, y] }) => x < b && y > a);
  const points = [
    a,
    ...segments.flatMap(v => v.time).filter(t => t > a && t < b),
  ];
  let total = Infinity,
    qualified = Infinity;
  for (const point of points) {
    const present = segments.filter(
      ({ time: [x, y] }) => x <= point && y > point,
    );
    total = Math.min(total, present.length);
    qualified = Math.min(
      qualified,
      present.filter(({ o }) =>
        staff.some(p => p.id === o.person && hasSkill(p, slot)),
      ).length,
    );
  }
  return {
    total,
    qualified,
    gap: total < slot.minimum || qualified < slot.qualified,
  };
};
export const gaps = (
  ward: Ward,
  m: string,
  staff: Person[],
  shifts: Shift[],
  zone: string,
) =>
  range(m).flatMap(date =>
    required(ward, date).flatMap(t => {
      const slot = { ...t, date, ward: ward.id, id: "", person: "" };
      const c = coverage(slot, staff, shifts, zone);
      return c.gap ? [{ ...slot, ...c }] : [];
    }),
  );
export const effects = (state: State, l: Leave): Impact[] => {
  const current = allLive(state).filter(
    s =>
      !state.leaves.some(x => x.id !== l.id && approved(x) && involved(x, s)),
  );
  return current
    .filter(s => involved(l, s) && s.ward === l.ward)
    .map(s => {
      const a = coverage(s, state.people, current, state.settings.zone),
        b = coverage(
          s,
          state.people,
          current.filter(x => x.id !== s.id),
          state.settings.zone,
        );
      return {
        date: s.date,
        code: s.code,
        before: a.total,
        after: b.total,
        min: s.minimum,
        missing: b.qualified < s.qualified ? s.skill : "",
      };
    });
};
export const summary = (
  p: Person,
  list: Shift[],
  zone: string,
  holidays: string[] = [],
) => {
  const mine = list.filter(s => s.person === p.id);
  return {
    planned: mine.reduce((n, s) => n + lengthOf(s, zone), 0),
    actual: mine.reduce((n, s) => n + (s.actual ?? 0), 0),
    nights: mine.filter(night).length,
    weekends: mine.filter(s => [0, 6].includes(weekDay(s.date))).length,
    holidays: mine.filter(s => holidays.includes(s.date)).length,
  };
};
function lookup<T>(map: Map<string, T>, key: string): T {
  const value = map.get(key);
  if (value === undefined) throw new Error("missing");
  return value;
}
export const generate = (
  state: State,
  ward: Ward,
  m: string,
  month: Month,
  mode: "minimal" | "balanced" | "wishes",
) => {
  const zone = state.settings.zone;
  const keep = month.draft.filter(
    s =>
      s.ward !== ward.id ||
      s.actual !== undefined ||
      s.locked === true ||
      mode === "minimal",
  );
  const staff = state.people.filter(p => p.wards.includes(ward.id));
  const used = [
    ...working(state).filter(s => s.ward !== ward.id || monthOf(s.date) !== m),
    ...keep.filter(s => s.ward === ward.id && !absent(state.leaves, s)),
  ];
  const byPerson = new Map(
    staff.map(p => [p.id, used.filter(s => s.person === p.id)]),
  );
  const wishes = new Map(
    month.preferences.map(i => [i.person + i.date, i.value]),
  );
  const loads = new Map(
    staff.map(p => [
      p.id,
      summary(
        p,
        lookup(byPerson, p.id).filter(s => monthOf(s.date) === m),
        zone,
      ),
    ]),
  );
  for (const date of range(m))
    for (const template of required(ward, date)) {
      const slot = duty(ward, date, template.code, "");
      const c = coverage(slot, staff, used, zone);
      for (
        let count = c.total, skilled = c.qualified;
        count < slot.minimum || skilled < slot.qualified;
        count++
      ) {
        const score = (p: Person) => {
          const pref = wishes.get(p.id + date),
            load = lookup(loads, p.id);
          const wish =
            pref === "off"
              ? 1000
              : pref === "extra" || pref === (night(slot) ? "night" : "day")
                ? -300
                : 0;
          return (
            ((load.planned +
              (night(slot) ? load.nights * 240 : 0) +
              ([0, 6].includes(weekDay(date)) ? load.weekends * 240 : 0)) *
              100) /
              p.fte +
            wish * (mode === "wishes" ? 10 : 1)
          );
        };
        const candidates = staff
          .map(p => ({ p, score: score(p) }))
          .sort((a, b) => a.score - b.score);
        const chosen = candidates.find(
          ({ p }) =>
            (skilled >= slot.qualified || hasSkill(p, slot)) &&
            fits(
              p,
              { ...slot, person: p.id },
              lookup(byPerson, p.id),
              state.leaves,
              zone,
            ),
        )?.p;
        if (!chosen) break;
        const s = { ...slot, person: chosen.id, id: crypto.randomUUID() };
        keep.push(s);
        used.push(s);
        lookup(byPerson, chosen.id).push(s);
        if (hasSkill(chosen, s)) skilled++;
        const load = lookup(loads, chosen.id);
        load.planned += lengthOf(s, zone);
        if (night(s)) load.nights++;
        if ([0, 6].includes(weekDay(date))) load.weekends++;
      }
    }
  return keep;
};
