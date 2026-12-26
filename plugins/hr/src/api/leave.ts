import type { Actor, Leave, Person, Policy, State, Command } from "../model";

import { active, add, before, lengthOf, monthOf } from "../calendar";
import { allLive, effects, involved } from "../schedule";

export function check(ok: unknown, code = "denied"): asserts ok {
  if (!ok) throw new Error(code);
}
export const allowed = (ids: number[], roles: number[]) => {
  if (!ids.length) return true;
  const held = new Set(roles);
  return ids.some(i => held.has(i));
};
export const eligible = (policy: Policy, roles: number[], ward: string) =>
  allowed(policy.roles, roles) &&
  (!policy.wards.length || policy.wards.includes(ward));
export const canDecide = (actor: Actor, l: Leave) =>
  actor.person !== l.person &&
  (actor.admin ||
    (actor.teams.includes(l.ward) &&
      allowed(l.policy.approvers, actor.roles) &&
      l.status !== "second"));
const reserved = (l: Leave) => !["cancelled", "rejected"].includes(l.status);
export const balance = (
  state: State,
  p: Person,
  policy: Policy,
  year: number,
  unit: string,
) => {
  const same = state.leaves.filter(
    l => l.person === p.id && +l.start.slice(0, 4) === year && reserved(l),
  );
  const hours = unit === "hours";
  const limit =
    policy.unit === "choice" && hours
      ? Math.ceil((policy.limit * 8 * p.fte) / 100)
      : policy.limit;
  return (
    limit +
    state.adjustments
      .filter(x => x.pool === policy.id && x.person === p.id && x.year === year)
      .reduce((a, b) => a + b.value, 0) -
    same
      .filter(l => l.kind === policy.id || l.policy.pool === policy.id)
      .reduce((n, l) => n + (hours ? l.minutes / 60 : l.days), 0)
  );
};
export const measure = (s: State, l: Leave) => {
  const duties = allLive(s).filter(a => involved(l, a));
  const days = new Set(duties.map(x => x.date)).size;
  const minutes = duties.reduce((n, x) => n + lengthOf(x, s.settings.zone), 0);
  return {
    minutes,
    days,
    estimate:
      !s.months[monthOf(l.start)]?.versions[l.ward] ||
      !s.months[monthOf(l.end)]?.versions[l.ward],
  };
};
export const validateBalance = (s: State, l: Leave, p: Person) => {
  const year = +l.start.slice(0, 4);
  const policy = l.policy;
  if (policy.unit === "choice")
    check(
      !s.leaves.some(
        x =>
          x.person === p.id &&
          x.kind === policy.id &&
          x.start.startsWith(String(year)) &&
          reserved(x) &&
          x.unit !== l.unit,
      ),
      "unit",
    );
  if (policy.unit !== "none")
    check(balance(s, p, policy, year, l.unit) >= -1e-6, "balance");
  if (policy.pool !== policy.id) {
    const pool = s.policies.find(k => k.id === policy.pool);
    check(pool && balance(s, p, pool, year, pool.unit) >= -1e-6, "balance");
  }
};
export const requestLeave = (
  s: State,
  p: Person,
  ward: string,
  today: string,
  cmd: Extract<Command, { type: "leave" }>,
  roles: number[],
) => {
  const policy = s.policies.find(x => x.id === cmd.kind);
  check(policy && eligible(policy, roles, ward));
  const { start, end } = cmd;
  check(
    start <= end &&
      active(p.start, p.end, start) &&
      active(p.start, p.end, end) &&
      start.slice(0, 4) === end.slice(0, 4) &&
      end < add(start, 92),
    "dates",
  );
  check(
    !s.leaves.some(
      l => l.person === p.id && reserved(l) && l.start <= end && l.end >= start,
    ),
    "overlap",
  );
  const unit = policy.unit === "choice" ? cmd.unit : policy.unit;
  const l: Leave = {
    id: crypto.randomUUID(),
    ward,
    person: p.id,
    kind: policy.id,
    start,
    end,
    minutes: 0,
    days: 0,
    status: "pending",
    due: start,
    estimate: false,
    unit,
    policy,
    source: cmd.source,
    reason: "",
    created: today,
  };
  Object.assign(l, measure(s, l));
  const calendarDays = 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
  if (l.estimate) {
    l.days = calendarDays;
    l.minutes = calendarDays * p.minutes;
  }
  if (unit === "hours" && policy.unit === "choice") {
    check(
      start === end &&
        cmd.minutes > 0 &&
        cmd.minutes % 60 === 0 &&
        cmd.minutes <= l.minutes,
      "hours",
    );
    l.minutes = cmd.minutes;
  }
  if (policy.unit !== "none") check(l.minutes > 0, "hours");
  const size =
    policy.basis === "calendar"
      ? calendarDays
      : policy.basis === "working"
        ? l.days
        : l.minutes / 60;
  const rule = policy.rules.findLast(r => r.min <= size) ?? policy.rules[0];
  l.due = add(start, -rule.by);
  const notice = before(start, rule.notice, rule.unit);
  const immediate =
    rule.mode === "record" || policy.id === "force" || policy.id === "urgent";
  if (!immediate && rule.strict) check(today <= notice, "deadline");
  if (immediate) l.status = "approved";
  else if (
    rule.mode === "auto" &&
    today <= notice &&
    !l.estimate &&
    !allLive(s).some(a => involved(l, a) && a.ward !== ward) &&
    !effects(s, l).some(i => i.after < i.min || i.missing)
  )
    l.status = "approved";
  l.double = rule.mode === "double";
  l.notice = notice;
  s.leaves.push(l);
  validateBalance(s, l, p);
  return l;
};
