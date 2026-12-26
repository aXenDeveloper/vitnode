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
  const wards = s.wards.filter(
    w => admin || (team ? actor.teams : (self?.wards ?? [])).includes(w.id),
  );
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
  const offers = m.offers.filter(
    o =>
      local.some(x => x.id === o.first) &&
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
      x => own(x) || (manage && people.some(p => p.id === x.person)),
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
        people.some(p => p.id === l.person),
    )
    .flatMap(l =>
      local
        .concat(visible.draft)
        .filter(a => a.person === l.person && active(l.start, l.end, a.date))
        .map(a => a.id),
    );
  const available: View["available"] = {};
  if (manage)
    for (const a of local.filter(x => blocked.includes(x.id)))
      available[a.id] = all
        .filter(p => validSwap(s, a, p))
        .sort(
          (a, b) =>
            summary(a, local, s.settings.zone).planned -
            summary(b, local, s.settings.zone).planned,
        )
        .map(p => p.id);
  const impact = manage
    ? Object.fromEntries(leaves.map(l => [l.id, effects(s, l)]))
    : {};
  const totals = Object.fromEntries(
    people.map(p => [p.id, summary(p, local, s.settings.zone).planned]),
  );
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
    blocked,
    benefitAllowed: allowed(s.settings.benefitRoles, actor.roles),
  };
};
