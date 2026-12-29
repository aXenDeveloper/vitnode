import { describe, it, expect } from "vitest";

import type { Command } from "./model";

import { requestLeave, balance } from "./api/leave";
import { project } from "./api/view";
import { identity, apply } from "./api/workflow";
import { add, before, cutoff, lengthOf } from "./calendar";
import { initial, newWard, person, emptyMonth } from "./defaults";
import { duty, fits, coverage, gaps, generate } from "./schedule";

const month = "2027-05",
  date = month + "-10",
  today = "2027-04-10";
const setup = () => {
  const s = initial(),
    w = newWard(),
    m = emptyMonth();
  s.wards = [w];
  s.months[month] = m;
  s.people = Array.from({ length: 10 }, (_, i) => ({
    ...person(w.id, "2027-01-01"),
    name: "RN" + String(i),
    number: String(i),
    user: i + 1,
    lead: i === 0 ? [w.id] : [],
  }));
  const [lead, a, b] = s.people;
  const roles = new Map([
    [1, [1]],
    [2, [2, 4]],
    [3, [3]],
  ]);
  const act = (user: number, action: Command, admin = false) =>
    apply(
      s,
      identity(s, user, admin, today, roles),
      { month, ward: w.id, team: false, revision: 0, action },
      today + "T10:00",
      roles,
    );
  const request = {
    type: "leave" as const,
    kind: "annual",
    person: a.id,
    start: date,
    end: add(date, 7),
    minutes: 0,
    unit: "days" as const,
    preview: false,
    source: "self" as const,
  };
  s.policies[0].limit = 160;
  return { s, w, m, act, lead, a, b, request, roles };
};
describe("ward roster", () => {
  it("only supervisors can record an offline reply and it still requires confirmation", () => {
    const { s, w, m, a, b, act, roles } = setup();
    b.user = null;
    const x = duty(w, date, "D", a.id);
    m.live = [x];
    m.draft = structuredClone(m.live);
    const invite = {
      type: "invite" as const,
      id: x.id,
      target: b.id,
      other: null,
      deadline: "2099-01-01T12:00:00Z",
    };
    expect(() => act(2, invite)).toThrow("account");
    act(1, invite);
    const reply = {
      type: "offer" as const,
      id: m.offers[0].id,
      operation: "phoneAccept" as const,
    };
    expect(() => act(2, reply)).toThrow("denied");
    act(1, reply);
    expect(x.person).toBe(a.id);
    act(1, { ...reply, operation: "confirm" });
    expect(x.person).toBe(b.id);
    expect(
      project(
        s,
        identity(s, 2, false, today, roles),
        { month, team: false },
        today,
      ).offlineTargets,
    ).toEqual([]);
  });
  it("shows an hourly choice even in a later month and hides it from other employees", () => {
    const { s, w, a, request, roles } = setup();
    requestLeave(
      s,
      a,
      w.id,
      today,
      { ...request, kind: "force", minutes: 60, unit: "hours", end: date },
      [2],
    );
    const view = (user: number) =>
      project(
        s,
        identity(s, user, false, today, roles),
        { month: "2027-06", team: false },
        today,
      );
    expect(view(2).hourlyChoices).toEqual(["force"]);
    expect(view(2).balances.forcehours).toBe(15);
    expect(view(3).hourlyChoices).toEqual([]);
  });

  it("can enforce one calendar month for eight days, or route a late exception to review", () => {
    const { s, w, a, request } = setup();
    s.policies[0].rules[2].strict = true;
    expect(() => requestLeave(s, a, w.id, add(today, 1), request, [2])).toThrow(
      "deadline",
    );
    s.policies[0].rules[2].strict = false;
    expect(requestLeave(s, a, w.id, add(today, 1), request, [2]).status).toBe(
      "pending",
    );
  });
  it("keeps recorded hours locked through bulk roster replacements", () => {
    const { m, w, a, act, s } = setup();
    const slot = { ...duty(w, date, "D", a.id), actual: 710 };
    m.live = [slot];
    m.draft = [structuredClone(slot)];
    expect(() =>
      act(1, { type: "period", operation: "copy", reason: "" }),
    ).toThrow("closed");
    expect(generate(s, w, month, m, "balanced")).toContainEqual(slot);
    m.draft = [];
    expect(() =>
      act(1, { type: "period", operation: "publish", reason: "" }),
    ).toThrow("closed");
  });
  it("keeps self-service out of settled periods and days with recorded hours", () => {
    const { act, m, request, w, a } = setup();
    m.closedWards.push(w.id);
    expect(() => act(2, request)).toThrow("closed");
    m.closedWards = [];
    m.live.push({ ...duty(w, date, "D", a.id), actual: 455 });
    expect(() => act(2, request)).toThrow("closed");
  });
  it("protects the second month of a leave spanning a settlement boundary", () => {
    const { act, request, w, s } = setup();
    s.months["2027-06"] = { ...emptyMonth(), closedWards: [w.id] };
    expect(() =>
      act(2, { ...request, start: "2027-05-31", end: "2027-06-02" }),
    ).toThrow("closed");
  });
  it("uses the last day of a short month and distinct calendar deadlines", () => {
    expect(before("2027-03-31", 1, "months")).toBe("2027-02-28");
    expect(before("2027-03-31", 30)).toBe("2027-03-01");
    expect(cutoff("2027-03", initial().settings)).toBe("2027-02-19T00:00");
  });
  it("counts actual elapsed time crossing both Warsaw clock changes", () => {
    const w = newWard();
    expect(lengthOf(duty(w, "2027-03-27", "N", "1"), "Europe/Warsaw")).toBe(
      660,
    );
    expect(lengthOf(duty(w, "2027-10-30", "N", "1"), "Europe/Warsaw")).toBe(
      780,
    );
  });
  it("rejects back-to-back work across ward and period boundaries", () => {
    const { a, w, s } = setup();
    const other = newWard();
    a.wards.push(other.id);
    expect(
      fits(
        a,
        duty(w, "2027-05-01", "D", a.id),
        [duty(other, "2027-04-30", "N", a.id)],
        [],
        s.settings.zone,
      ),
    ).toBe(false);
  });
  it("detects partial coverage and an expired qualification", () => {
    const { a, w, s } = setup(),
      slot = { ...duty(w, date, "D", a.id), skill: "lead", qualified: 1 };
    a.skills = [{ name: "lead", until: add(date, -1) }];
    expect(coverage(slot, [a], [slot], s.settings.zone)).toEqual({
      total: 1,
      qualified: 0,
      gap: true,
    });
    expect(
      coverage(slot, [a], [{ ...slot, start: "08:00" }], s.settings.zone).total,
    ).toBe(0);
  });
  it("preserves a manual assignment, produces a complete proposal and keeps drafts private", () => {
    const { a, w, s, m, act, roles } = setup();
    act(1, { type: "assign", items: [{ person: a.id, date, code: "D" }] });
    const slots = generate(s, w, month, m, "balanced");
    expect(slots).toContainEqual(m.draft[0]);
    expect(gaps(w, month, s.people, slots, s.settings.zone)).toHaveLength(0);
    const v = project(
      s,
      identity(s, 2, false, today, roles),
      { month, team: false },
      today,
    );
    expect(v.months[month].draft).toEqual([]);
    expect(v.people[0].user).toBeNull();
    expect(() => act(2, { type: "assign", items: [] })).toThrow("denied");
    expect(() =>
      act(1, { type: "period", operation: "publish", reason: "" }),
    ).toThrow("gap");
  });
  it("does not grant authority over another team or outside delegation dates", () => {
    const { s, w, a, roles } = setup();
    const other = newWard();
    s.wards.push(other);
    w.deputy = a.id;
    w.from = today;
    w.until = today;
    expect(identity(s, 2, false, today, roles).teams).toEqual([w.id]);
    expect(identity(s, 2, false, add(today, 1), roles).teams).toEqual([]);
    expect(() =>
      project(
        s,
        identity(s, 1, false, today, roles),
        { team: true, month, ward: other.id },
        today,
      ),
    ).toThrow("denied");
  });
  it("separates the calendar notice threshold and 12-hour charges", () => {
    const { s, w, m, a, request, act } = setup();
    m.versions[w.id] = 1;
    m.live = [duty(w, date, "D", a.id), duty(w, add(date, 1), "N", a.id)];
    const leave = requestLeave(s, a, w.id, today, request, [2]);
    expect(leave.notice).toBe(today);
    expect(leave.minutes).toBe(1440);
    expect(balance(s, a, s.policies[0], 2027, "hours")).toBe(136);
    expect(() =>
      act(
        2,
        { type: "decision", id: leave.id, operation: "approve", reason: "" },
        true,
      ),
    ).toThrow();
    act(1, {
      type: "decision",
      id: leave.id,
      operation: "approve",
      reason: "",
    });
    act(2, { type: "decision", id: leave.id, operation: "cancel", reason: "" });
    act(1, {
      type: "decision",
      id: leave.id,
      operation: "approve",
      reason: "",
    });
    expect(balance(s, a, s.policies[0], 2027, "hours")).toBe(160);
    expect(() =>
      act(1, {
        type: "decision",
        id: leave.id,
        operation: "approve",
        reason: "",
      }),
    ).toThrow();
  });
  it("applies role gates and different first thresholds for exactly seven days", () => {
    const { s, w, a, request } = setup();
    s.policies[0].roles = [4];
    expect(() => requestLeave(s, a, w.id, today, request, [2])).toThrow(
      "denied",
    );
    expect(
      requestLeave(s, a, w.id, today, { ...request, end: add(date, 6) }, [2, 4])
        .notice,
    ).toBe("2027-05-03");
  });
  it("records force majeure immediately and locks the selected unit", () => {
    const { s, w, a, request } = setup();
    const first = {
      ...request,
      kind: "force",
      minutes: 60,
      unit: "hours" as const,
      end: date,
    };
    expect(requestLeave(s, a, w.id, date, first, [2]).status).toBe("approved");
    expect(() =>
      requestLeave(
        s,
        a,
        w.id,
        date,
        { ...first, start: add(date, 1), end: add(date, 1), unit: "days" },
        [2],
      ),
    ).toThrow("unit");
  });
  it("promotes a waiting colleague when overnight parking is released", () => {
    const { s, m, act } = setup();
    s.settings.spots = 1;
    const parking = {
      type: "parking" as const,
      date,
      night: true,
      release: false,
    };
    act(2, parking);
    act(3, { ...parking, date: add(date, 1) });
    expect(m.parking.map(x => x.spot)).toEqual([1, 0]);
    act(2, { ...parking, release: true });
    expect(m.parking[0].spot).toBe(1);
  });
  it("enforces benefit deadlines independently of cron", () => {
    const { s, roles } = setup();
    s.settings.options = ["Plus"];
    expect(() =>
      apply(
        s,
        identity(s, 2, false, today, roles),
        {
          team: false,
          month,
          action: { type: "benefit", value: "Plus" },
          revision: 0,
        },
        cutoff(month, s.settings),
        roles,
      ),
    ).toThrow("deadline");
  });
  it("exchanges both shifts only after consent and supervisor approval", () => {
    const { act, m, a, b, w } = setup();
    const x = duty(w, date, "D", a.id),
      y = duty(w, add(date, 3), "D", b.id);
    m.live = [x, y];
    m.draft = structuredClone(m.live);
    act(2, {
      type: "invite",
      id: x.id,
      other: y.id,
      target: b.id,
      deadline: "2099-01-01T12:00:00Z",
    });
    const id = m.offers[0].id;
    expect(() => act(1, { type: "offer", id, operation: "confirm" })).toThrow();
    act(3, { type: "offer", id, operation: "accept" });
    expect(x.person).toBe(a.id);
    act(1, { type: "offer", id, operation: "confirm" });
    expect(x.person).toBe(b.id);
    expect(y.person).toBe(a.id);
    expect(() => act(1, { type: "offer", id, operation: "confirm" })).toThrow();
  });
});
