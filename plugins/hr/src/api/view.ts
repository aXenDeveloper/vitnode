import type { Actor, State, View, Month, RequestData } from "../model";

import { active, cutoff } from "../calendar";
import { emptyMonth } from "../defaults";
import { effects, summary } from "../schedule";
import { allowed, balance, canDecide, check, eligible } from "./leave";
import { validSwap } from "./workflow";

/** Construct a new restricted response. In particular no unpublished work or colleague balances reach self service. */
export const project = (
  s: State,
  actor: Actor,
  req: Omit<RequestData, "action" | "revision">,
  today: string,
  history: View["history"] = [],
): View => {
  const { month, team } = req;
  const self = s.people.find(p => p.id === actor.person);
  const admin = actor.admin;
  const visibleTeams = new Set(team ? actor.teams : self?.wards);
  const wards = s.wards.filter(w => admin || visibleTeams.has(w.id));
  const w = req.ward ?? wards[0]?.id;
  check((admin && !w) || wards.some(x => x.id === w));
  const manage = admin || (team && actor.teams.includes(w));
  const all = s.people.filter(p => p.wards.includes(w));
  const people = all
    .filter(p => manage || active(p.start, p.end, today) || p.id === self?.id)
    .map(p =>
      admin
        ? p
        : manage
          ? {
              ...p,
              user: null,
              profile: [],
              wards: [w],
              lead: p.lead.filter(a => a === w),
            }
          : p.id === self?.id
            ? p
            : {
                ...p,
                skills: [],
                user: null,
                number: "",
                contract: "",
                start: "",
                end: null,
                minutes: 0,
                cap: 0,
                rest: 0,
                weekly: 0,
                allowed: [],
                fte: 0,
                profile: [],
                wards: [w],
                lead: [],
              },
    );
  const m = s.months[month] ?? emptyMonth();
  const own = (x: { person: string }) => x.person === actor.person;
  const local = m.live.filter(x => x.ward === w);
  const localIds = new Set(local.map(a => a.id)),
    personIds = new Set(people.map(p => p.id));
  const offers = m.offers.filter(
    o =>
      localIds.has(o.first) &&
      (manage || o.owner === actor.person || o.target === actor.person),
  );
  const visible: Month = {
    draft: manage ? m.draft.filter(a => a.ward === w) : [],
    live: local.map(a =>
      manage || own(a)
        ? a
        : { ...a, actual: undefined, ack: undefined, place: undefined },
    ),
    preferences: m.preferences.filter(
      x => own(x) || (manage && personIds.has(x.person)),
    ),
    benefits: admin ? m.benefits : m.benefits.filter(own),
    parking: admin ? m.parking : m.parking.filter(own),
    sealed: m.sealed,
    offers,
    versions: { [w]: m.versions[w] ?? 0 },
    closedWards: m.closedWards.filter(id => id === w),
  };
  const relevant = s.leaves.filter(
    l => l.start <= month + "-31" && l.end >= month + "-01" && l.ward === w,
  );
  const leaves = relevant.filter(l => manage || own(l));
  const blocked = s.leaves
    .filter(
      l =>
        (l.status === "approved" || l.status === "cancel") &&
        personIds.has(l.person),
    )
    .flatMap(l =>
      local
        .concat(visible.draft)
        .filter(a => a.person === l.person && active(l.start, l.end, a.date))
        .map(a => a.id),
    );
  const absences = new Set(blocked);
  const worked = local.filter(a => !absences.has(a.id));
  const totals = Object.fromEntries(
    people.map(p => [p.id, summary(p, worked, s.settings.zone).planned]),
  );
  const available: View["available"] = {};
  if (manage)
    for (const a of local.filter(x => absences.has(x.id)))
      available[a.id] = all
        .filter(p => validSwap(s, a, p))
        .sort((a, b) => totals[a.id] - totals[b.id])
        .map(p => p.id);
  const impact = manage
    ? Object.fromEntries(leaves.map(l => [l.id, effects(s, l)]))
    : {};

  const policies = s.policies.filter(
    p => admin || manage || eligible(p, actor.roles, w),
  );
  const balances: View["balances"] = {};
  if (self)
    for (const p of policies)
      for (const unit of ["hours", "days"])
        balances[p.id + unit] = balance(s, self, p, +month.slice(0, 4), unit);
  return {
    actor,
    today,
    people,
    history,
    wards,
    policies,
    settings: s.settings,
    leaves,
    adjustments: admin ? s.adjustments : [],
    months: { [month]: visible },
    revision: s.revision,
    cutoff: cutoff(month, s.settings),
    eligible: policies.filter(p => eligible(p, actor.roles, w)).map(p => p.id),
    canApprove: leaves.filter(l => canDecide(actor, l)).map(l => l.id),
    available,
    impact,
    totals,
    balances,
    hourlyChoices: s.leaves
      .filter(
        l =>
          own(l) &&
          l.start.startsWith(month.slice(0, 4)) &&
          l.policy.unit === "choice" &&
          l.unit === "hours" &&
          l.status !== "cancelled" &&
          l.status !== "rejected",
      )
      .map(l => l.kind),
    offlineTargets: manage
      ? all.filter(p => p.user === null).map(p => p.id)
      : [],
    blocked: [...absences],
    benefitAllowed: allowed(s.settings.benefitRoles, actor.roles),
  };
};
