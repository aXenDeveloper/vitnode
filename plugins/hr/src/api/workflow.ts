import type {
  Actor,
  Command,
  Month,
  Person,
  RequestData,
  Shift,
  State,
  Ward,
} from "../model";

import { active, add, cutoff, monthOf, monthOffset, range } from "../calendar";
import { emptyMonth } from "../defaults";
import {
  coverage,
  absent,
  approved,
  duty,
  fits,
  gaps,
  generate,
  working,
} from "../schedule";
import {
  allowed,
  canDecide,
  check,
  measure,
  requestLeave,
  validateBalance,
} from "./leave";
import { release, reserve } from "./parking";

export const replace = <T extends { id: string }>(list: T[], item: T) => {
  const index = list.findIndex(x => x.id === item.id);
  if (index < 0) list.push(item);
  else list[index] = item;
};
export const roleSet = (p: Person, roles: Map<number, number[]>) =>
  p.user ? (roles.get(p.user) ?? []) : p.profile;
export const identity = (
  s: State,
  user: number,
  admin: boolean,
  today: string,
  roles: Map<number, number[]>,
): Actor => {
  const p = s.people.find(
    x => x.user === user && active(x.start, x.end, today),
  );
  check(admin || p);
  const leads = new Set(p?.lead);
  const teams = s.wards
    .filter(
      w =>
        admin ||
        leads.has(w.id) ||
        (w.deputy === p?.id &&
          w.from &&
          w.until &&
          active(w.from, w.until, today)),
    )
    .map(w => w.id);
  return {
    id: user,
    admin,
    person: p?.id ?? "",
    teams,
    roles: roles.get(user) ?? [],
  };
};
export const validSwap = (
  s: State,
  slot: Shift,
  target: Person,
  other?: Shift,
) => {
  const owner = s.people.find(p => p.id === slot.person);
  if (
    !owner ||
    slot.actual !== undefined ||
    slot.person === target.id ||
    !target.wards.includes(slot.ward) ||
    (other &&
      (other.person !== target.id ||
        other.ward !== slot.ward ||
        other.actual !== undefined ||
        absent(s.leaves, other) ||
        absent(s.leaves, slot)))
  )
    return false;
  const rest = working(s).filter(a => a.id !== slot.id && a.id !== other?.id);
  const next = { ...slot, person: target.id },
    second = other ? { ...other, person: owner.id } : null;
  if (
    !fits(target, next, rest, s.leaves, s.settings.zone) ||
    (second && !fits(owner, second, rest, s.leaves, s.settings.zone))
  )
    return false;
  const list = second ? [...rest, next, second] : [...rest, next];
  return [next, second].every(
    x => !x || !coverage(x, s.people, list, s.settings.zone).gap,
  );
};

const editRoster = (
  s: State,
  m: Month,
  ward: Ward,
  month: string,
  cmd: Extract<Command, { type: "assign" | "generate" | "period" }>,
) => {
  const w = ward.id;
  const old = m.live.filter(x => x.ward === w);
  const isolated = m.draft.filter(x => x.ward !== w);
  const setDraft = (slots: Shift[]) => {
    m.draft = [...isolated, ...slots];
  };
  if (cmd.type === "period") {
    switch (cmd.operation) {
      case "reopen":
        check(cmd.reason);
        m.closedWards = m.closedWards.filter(x => x !== w);
        return;
      case "close":
        check(
          old.length &&
            old.every(x => x.actual !== undefined || absent(s.leaves, x)),
          "hours",
        );
        m.closedWards.push(w);
        return;
      case "restore":
        setDraft(structuredClone(old));
        return;
      case "copy": {
        check(
          old.every(x => x.actual === undefined),
          "closed",
        );
        const prev = monthOffset(month, -1);
        const rows = s.months[prev]?.live.filter(x => x.ward === w) ?? [];
        check(rows.length, "missing");
        setDraft(
          range(month).flatMap((date, i) =>
            rows
              .filter(
                x => x.date === add(prev + "-01", i) && !absent(s.leaves, x),
              )
              .map(x => duty(ward, date, x.code, x.person)),
          ),
        );
        return;
      }
      case "remind":
        return;
      case "publish":
        break;
    }
  }
  if (cmd.type === "assign") {
    const cells = new Map(
      m.draft.filter(a => a.ward === w).map(a => [a.person + a.date, a]),
    );
    for (const item of cmd.items) {
      const { date, person, code } = item;
      check(
        monthOf(date) === month &&
          s.people.some(x => x.id === person && x.wards.includes(w)),
      );
      const k = person + date;
      const existing = cells.get(k);
      check(existing?.actual === undefined, "closed");
      if (!code) {
        cells.delete(k);
        continue;
      }
      const slot = duty(ward, date, code, person);
      slot.start = item.start ?? slot.start;
      slot.end = item.end ?? slot.end;
      slot.locked = true;
      check(slot.start !== slot.end && !absent(s.leaves, slot), "overlap");
      cells.set(k, slot);
    }
    setDraft([...cells.values()]);
  }
  if (cmd.type === "generate") {
    m.draft = generate(s, ward, month, m, cmd.strategy);
    return;
  }
  const slots = m.draft.filter(a => a.ward === w && !absent(s.leaves, a));
  const all = [
    ...working(s).filter(x => x.ward !== w || monthOf(x.date) !== month),
    ...slots,
  ];
  const byPerson = new Map(
    s.people.map(p => [p.id, all.filter(x => x.person === p.id)]),
  );
  const staffById = new Map(s.people.map(p => [p.id, p]));
  for (const a of slots) {
    const p = staffById.get(a.person);
    check(
      p && fits(p, a, byPerson.get(p.id) ?? [], s.leaves, s.settings.zone),
      "rest",
    );
  }
  if (cmd.type === "period") {
    check(
      old.every(
        x =>
          x.actual === undefined ||
          slots.some(
            a =>
              a.id === x.id && a.actual === x.actual && a.person === x.person,
          ),
      ),
      "closed",
    );
    check(!gaps(ward, month, s.people, slots, s.settings.zone).length, "gap");
    m.live = [
      ...m.live.filter(a => a.ward !== w),
      ...structuredClone(m.draft.filter(a => a.ward === w)),
    ];
    m.versions[w] = (m.versions[w] ?? 0) + 1;
  }
};
export interface Notice {
  people: string[];
  event:
    | "approved"
    | "rejected"
    | "review"
    | "change"
    | "reminder"
    | "parking"
    | "invite"
    | "benefit"
    | "cancelled";
}
export const apply = (
  s: State,
  actor: Actor,
  req: RequestData,
  now: string,
  roles: Map<number, number[]>,
) => {
  const { month, action: c } = req;
  const today = now.slice(0, 10),
    year = +month.slice(0, 4);
  const notices: Notice[] = [];
  const notify = (event: Notice["event"], ...people: string[]) => {
    if (people.length) notices.push({ event, people });
  };
  const preview = "preview" in c && c.preview;
  const m = (s.months[month] ??= emptyMonth());
  const ward = s.wards.find(x => x.id === req.ward);
  const me = actor.person;
  const manager = !!ward && actor.teams.includes(ward.id);
  const staff = (id: string) => {
    const p = s.people.find(x => x.id === id);
    check(p && ward && p.wards.includes(ward.id));
    return p;
  };
  const leads = () =>
    s.people
      .filter(
        x =>
          x.lead.includes(req.ward ?? "") ||
          (ward &&
            x.id === ward.deputy &&
            ward.from &&
            active(ward.from, ward.until, today)),
      )
      .map(p => p.id);
  const closed = !!ward && m.closedWards.includes(ward.id);
  const live = (id: string) => {
    const a = m.live.find(x => x.id === id && x.ward === ward?.id);
    check(a, "missing");
    return a;
  };
  const sync = (slot: Shift) => {
    const d = m.draft.find(a => a.id === slot.id);
    if (d) Object.assign(d, slot);
  };
  const verifyOpen = (start: string, end: string, person: string) => {
    for (const [period, data] of Object.entries(s.months)) {
      if (period < monthOf(start) || period > monthOf(end)) continue;
      check(
        !data.closedWards.includes(req.ward ?? "") &&
          !data.live.some(
            a =>
              a.person === person &&
              a.date >= start &&
              a.date <= end &&
              (a.actual !== undefined || data.closedWards.includes(a.ward)),
          ),
        "closed",
      );
    }
  };
  const authorized = actor.admin;
  switch (c.type) {
    case "ward":
      check(authorized);
      check(
        !c.value.deputy ||
          (c.value.from &&
            c.value.until &&
            c.value.from <= c.value.until &&
            s.people.some(
              p => p.id === c.value.deputy && p.wards.includes(c.value.id),
            )),
      );
      replace(s.wards, c.value);
      break;
    case "people": {
      check(authorized);
      check(
        new Set(c.values.map(p => p.id)).size === c.values.length,
        "duplicate",
      );
      for (const p of c.values) {
        check(p.wards.every(id => s.wards.some(w => w.id === id)));
        check(!p.user || roles.has(p.user), "account");
        replace(s.people, p);
      }
      const users = s.people.flatMap(x => (x.user ? [x.user] : []));
      check(
        new Set(users).size === users.length &&
          new Set(s.people.map(x => x.number)).size === s.people.length,
        "duplicate",
      );
      break;
    }
    case "settings":
      check(authorized);
      s.settings = c.value;
      break;
    case "policy":
      check(authorized);
      check(
        c.value.pool === c.value.id ||
          s.policies.some(k => k.id === c.value.pool && k.pool === k.id),
      );
      replace(s.policies, c.value);
      break;
    case "adjust":
      check(authorized);
      staff(c.person);
      s.adjustments.push({
        id: crypto.randomUUID(),
        person: c.person,
        pool: c.pool,
        year,
        reason: c.reason,
        value: c.value,
      });
      break;
    case "assign":
    case "generate":
    case "period": {
      check(manager && ward);
      if (closed)
        check(
          c.type === "period" && c.operation === "reopen" && authorized,
          "closed",
        );
      if (c.type === "period" && c.operation === "reopen") check(authorized);
      const old = m.live.filter(a => a.ward === ward.id);
      editRoster(s, m, ward, month, c);
      if (c.type === "period") {
        if (c.operation === "publish") {
          const current = m.live.filter(a => a.ward === ward.id);
          const changed = [
            ...old.filter(a => !current.some(b => a.id === b.id)),
            ...current.filter(a => !old.some(b => a.id === b.id)),
          ];
          notify("change", ...changed.map(a => a.person));
        }
        if (c.operation === "remind")
          notify("reminder", ...old.filter(a => !a.ack).map(a => a.person));
      }
      break;
    }
    case "preference": {
      check(
        me &&
          ward &&
          monthOf(c.date) === month &&
          today <=
            monthOffset(month, -1) +
              "-" +
              String(ward.requestDay).padStart(2, "0"),
        "deadline",
      );
      staff(me);
      m.preferences = m.preferences.filter(
        x => x.date !== c.date || x.person !== me,
      );
      if (c.value !== "clear")
        m.preferences.push({ person: me, date: c.date, value: c.value });
      break;
    }
    case "leave": {
      check(
        ward &&
          monthOf(c.start) === month &&
          (me === c.person
            ? c.source === "self"
            : manager && c.source !== "self"),
      );
      check(c.source !== "self" || c.start >= today, "dates");
      verifyOpen(c.start, c.end, c.person);
      const p = staff(c.person);
      const l = requestLeave(s, p, ward.id, today, c, roleSet(p, roles));
      if (approved(l)) {
        notify("approved", p.id);
        notify("parking", ...release(s, p.id, l.start, l.end));
      }
      notify("review", ...leads());
      break;
    }
    case "decision": {
      const l = s.leaves.find(
        x => x.id === c.id && x.ward === ward?.id && monthOf(x.start) === month,
      );
      check(l);
      verifyOpen(l.start, l.end, l.person);
      const own = me === l.person;
      check((c.operation === "cancel" && own) || canDecide(actor, l));
      if (c.operation === "cancel") {
        check(own && ["pending", "second", "approved"].includes(l.status));
        l.status = approved(l) ? "cancel" : "cancelled";
        notify("review", ...leads());
        break;
      }
      if (c.operation === "reconcile") {
        check(
          l.estimate &&
            l.policy.unit !== "choice" &&
            l.status !== "cancelled" &&
            l.status !== "rejected",
        );
        const actual = measure(s, l);
        check(
          !actual.estimate && (actual.minutes > 0 || l.policy.unit === "none"),
          "hours",
        );
        Object.assign(l, actual);
        validateBalance(s, l, staff(l.person));
        break;
      }
      check(["pending", "second", "cancel"].includes(l.status));
      if (c.operation === "reject") {
        check(c.reason, "reason");
        l.status = l.status === "cancel" ? "approved" : "rejected";
        notify("rejected", l.person);
      } else if (l.status === "cancel") {
        l.status = "cancelled";
        notify("cancelled", l.person);
      } else if (l.status === "pending" && l.double) {
        l.status = "second";
        l.reviewer = actor.id;
        notify("review", ...leads());
      } else {
        check(l.reviewer !== actor.id);
        validateBalance(s, l, staff(l.person));
        l.status = "approved";
        notify("approved", l.person);
        notify("parking", ...release(s, l.person, l.start, l.end));
      }
      l.reason = c.reason;
      break;
    }
    case "invite": {
      const a = live(c.id);
      check(
        !closed &&
          (manager || me === a.person) &&
          Date.parse(c.deadline) > Date.now() &&
          a.date >= today,
      );
      const b = c.other ? live(c.other) : undefined;
      check(!b || b.date >= today, "dates");
      check(manager || staff(c.target).user !== null, "account");
      check(!a.actual && validSwap(s, a, staff(c.target), b), "rest");
      check(
        !m.offers.some(
          x =>
            x.first === c.id &&
            x.target === c.target &&
            ["asked", "ready"].includes(x.status) &&
            Date.parse(x.deadline) > Date.now(),
        ),
        "duplicate",
      );
      m.offers.push({
        id: crypto.randomUUID(),
        first: a.id,
        other: c.other,
        owner: a.person,
        target: c.target,
        status: "asked",
        deadline: c.deadline,
      });
      notify("invite", c.target);
      break;
    }
    case "offer": {
      const o = m.offers.find(x => x.id === c.id);
      check(o && !closed && Date.parse(o.deadline) > Date.now(), "deadline");
      const a = live(o.first);
      check(a.person === o.owner);
      if (c.operation !== "confirm") {
        check(o.status === "asked" && a.date >= today, "deadline");
        const phone =
          c.operation === "phoneAccept" || c.operation === "phoneDecline";
        if (phone) check(manager && staff(o.target).user === null);
        else check(o.target === me);
        o.status =
          c.operation === "accept" || c.operation === "phoneAccept"
            ? "ready"
            : "closed";
        notify("review", ...leads());
        break;
      }
      check(manager && o.status === "ready" && a.date >= today);
      const b = o.other ? live(o.other) : undefined;
      check(!b || b.date >= today, "dates");
      check(validSwap(s, a, staff(o.target), b), "rest");
      a.person = o.target;
      a.ack = false;
      sync(a);
      if (b) {
        b.person = o.owner;
        b.ack = false;
        sync(b);
      }
      for (const other of m.offers)
        if (
          [other.first, other.other].some(
            id => id && (id === a.id || id === b?.id),
          ) &&
          other.status !== "done"
        )
          other.status = "closed";
      o.status = "done";
      m.versions[a.ward] = (m.versions[a.ward] ?? 0) + 1;
      notify("change", o.target, o.owner);
      break;
    }
    case "actual":
    case "ack":
    case "location": {
      const a = live(c.id);
      if (c.type === "actual") {
        check(manager && !closed);
        check(!absent(s.leaves, a), "overlap");
        a.actual = c.value;
      } else {
        check(me === a.person);
        if (c.type === "ack") a.ack = true;
        else {
          check(
            !closed &&
              a.remote &&
              (c.value === "site" || s.settings.locations.includes(c.value)),
          );
          a.place = c.value;
          if (c.value !== "site")
            notify("parking", ...release(s, me, a.date, a.date));
          notify("review", ...leads());
        }
      }
      sync(a);
      break;
    }
    case "parking": {
      check(me && monthOf(c.date) === month && c.date >= today, "dates");
      notify(
        "parking",
        ...(c.release
          ? release(s, me, c.date, c.date)
          : reserve(s, m, me, c.date, c.night)),
      );
      break;
    }
    case "benefit": {
      check(
        me &&
          s.settings.options.length &&
          allowed(s.settings.benefitRoles, actor.roles),
      );
      check(!m.sealed && now < cutoff(month, s.settings), "deadline");
      check(!c.value || s.settings.options.includes(c.value));
      m.benefits = m.benefits.filter(x => x.person !== me);
      check(
        !c.value ||
          !s.settings.limit ||
          m.benefits.filter(x => x.value).length < s.settings.limit,
        "full",
      );
      m.benefits.push({ person: me, value: c.value });
      break;
    }
    case "export":
      check(manager || (me && (c.format === "ics" || c.format === "print")));
      break;
  }
  return { preview, notices };
};
