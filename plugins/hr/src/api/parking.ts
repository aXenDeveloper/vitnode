import type { Month, State } from "../model";

import { active, add, monthOf } from "../calendar";
import { approved } from "../schedule";
import { check } from "./leave";

const reservations = (s: State) =>
  Object.values(s.months).flatMap(m => m.parking);
export const promote = (s: State) => {
  const all = reservations(s),
    changed: string[] = [];
  for (const r of all
    .filter(x => !x.spot)
    .sort((a, b) => a.date.localeCompare(b.date))) {
    const taken = new Set(
      all.filter(x => x.date <= r.last && x.last >= r.date).map(x => x.spot),
    );
    for (let spot = 1; spot <= s.settings.spots; spot++)
      if (!taken.has(spot)) {
        r.spot = spot;
        changed.push(r.person);
        break;
      }
  }
  return changed;
};
export const release = (s: State, p: string, start: string, end: string) => {
  for (const m of Object.values(s.months))
    m.parking = m.parking.filter(
      r => r.person !== p || !active(start, end, r.date),
    );
  return promote(s);
};
export const reserve = (
  s: State,
  m: Month,
  p: string,
  date: string,
  night: boolean,
) => {
  const last = night ? add(date, 1) : date;
  check(
    s.settings.spots > 0 &&
      !reservations(s).some(
        x => x.person === p && x.date <= last && x.last >= date,
      ) &&
      !s.leaves.some(
        l => approved(l) && l.person === p && active(l.start, l.end, date),
      ) &&
      !s.months[monthOf(date)].live.some(
        x => x.person === p && x.date === date && x.place && x.place !== "site",
      ),
    "overlap",
  );
  m.parking.push({ date, last, person: p, spot: 0 });
  return promote(s);
};
