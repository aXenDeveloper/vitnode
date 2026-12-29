import { z } from "zod";

const day = z.iso.date(),
  name = z.string().trim().min(1).max(80),
  key = z
    .string()
    .regex(/^[a-zA-Z0-9-]{1,60}$/)
    .refine(v => !(v in Object.prototype)),
  clock = z.iso.time({ precision: -1 });
const ids = z.array(z.int().positive()).max(100),
  duration = z.int().min(0).max(1440);
const shift = z
  .object({
    code: key,
    start: clock,
    end: clock,
    minimum: z.int().min(0).max(100),
    skill: z.string().max(50),
    qualified: z.int().min(0).max(100),
    weekdays: z.array(z.int().min(0).max(6)),
    remote: z.boolean(),
  })
  .refine(v => v.start !== v.end && (!v.qualified || !!v.skill));
export const wardSchema = z
  .object({
    id: key,
    name,
    shifts: z.array(shift).min(1).max(12),
    deputy: key.nullable(),
    until: day.nullable(),
    from: day.nullable(),
    requestDay: z.int().min(1).max(28),
    holidays: z.array(day).max(366),
  })
  .refine(w => new Set(w.shifts.map(s => s.code)).size === w.shifts.length);
export const personSchema = z
  .object({
    id: key,
    number: name,
    name,
    wards: z.array(key).min(1).max(30),
    lead: z.array(key).max(30),
    user: z.int().positive().nullable(),
    start: day,
    end: day.nullable(),
    position: name,
    minutes: z.int().min(1).max(1440),
    fte: z.int().min(1).max(100),
    rest: duration,
    weekly: z.int().min(0).max(168),
    cap: z.int().min(1).max(500),
    contract: name,
    allowed: z.array(key).max(30),
    skills: z.array(z.object({ name, until: day.nullable() })).max(50),
    profile: ids,
  })
  .refine(p => {
    const wards = new Set(p.wards);
    return (!p.end || p.end >= p.start) && p.lead.every(w => wards.has(w));
  });
export const ruleSchema = z.object({
  min: z.int().min(1).max(366),
  strict: z.boolean().optional(),
  notice: z.int().min(0).max(365),
  unit: z.enum(["days", "months"]),
  by: z.int().min(0).max(365),
  mode: z.enum(["auto", "manager", "double", "record"]),
});
export const policySchema = z
  .object({
    id: key,
    name,
    pool: key,
    unit: z.enum(["days", "hours", "choice", "none"]),
    limit: z.number().min(0).max(10000),
    roles: ids,
    approvers: ids,
    wards: z.array(key).max(30),
    basis: z.enum(["calendar", "working", "hours"]),
    rules: z.array(ruleSchema).min(1).max(20),
  })
  .refine(
    p =>
      p.rules[0]?.min === 1 &&
      p.rules.every((r, i) => !i || r.min > p.rules[i - 1].min),
  );
export const settingsSchema = z.object({
  zone: z
    .string()
    .max(60)
    .refine(s => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: s });
        return true;
      } catch {
        return false;
      }
    }),
  spots: z.int().min(0).max(999),
  locations: z.array(name).max(20),
  benefit: name,
  options: z.array(name).max(30),
  cutoff: z.int().min(0).max(28),
  hour: z.int().min(0).max(23),
  renew: z.boolean(),
  benefitRoles: ids,
  limit: z.int().min(0).max(10000),
});
export type Ward = z.infer<typeof wardSchema>;
export type Person = z.infer<typeof personSchema>;
export type Policy = z.infer<typeof policySchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Shift = z.infer<typeof shift> & {
  id: string;
  person: string;
  date: string;
  ward: string;
  ack?: boolean;
  actual?: number;
  place?: string;
  locked?: boolean;
};
export interface Leave {
  id: string;
  person: string;
  ward: string;
  start: string;
  end: string;
  kind: string;
  status:
    | "pending"
    | "second"
    | "approved"
    | "cancelled"
    | "rejected"
    | "cancel";
  minutes: number;
  days: number;
  unit: string;
  due: string;
  source: string;
  reason: string;
  policy: Policy;
  estimate: boolean;
  double?: boolean;
  notice?: string;
  created: string;
  reviewer?: number;
}
export interface Offer {
  id: string;
  first: string;
  other: string | null;
  owner: string;
  target: string;
  status: "asked" | "ready" | "done" | "closed";
  deadline: string;
}
export interface Month {
  draft: Shift[];
  live: Shift[];
  versions: Record<string, number>;
  closedWards: string[];
  preferences: { person: string; date: string; value: string }[];
  offers: Offer[];
  parking: { person: string; date: string; last: string; spot: number }[];
  benefits: { person: string; value: string }[];
  sealed: boolean;
}
export interface Adjustment {
  id: string;
  person: string;
  pool: string;
  year: number;
  value: number;
  reason: string;
}
export interface State {
  revision: number;
  settings: Settings;
  wards: Ward[];
  people: Person[];
  policies: Policy[];
  months: Record<string, Month>;
  leaves: Leave[];
  adjustments: Adjustment[];
}
export interface Actor {
  id: number;
  admin: boolean;
  person: string;
  teams: string[];
  roles: number[];
}
export type View = State & {
  actor: Actor;
  today: string;
  history: {
    id: number;
    at: string;
    action: string;
    actor: number;
    subject: string;
  }[];
  cutoff: string;
  eligible: string[];
  canApprove: string[];
  available: Record<string, string[]>;
  impact: Record<string, Impact[]>;
  totals: Record<string, number>;
  balances: Record<string, number>;
  hourlyChoices: string[];
  offlineTargets: string[];
  blocked: string[];
  benefitAllowed: boolean;
};
export interface Impact {
  date: string;
  code: string;
  before: number;
  after: number;
  min: number;
  missing: string;
}
const assignment = z.object({
  person: key,
  date: day,
  code: key.nullable(),
  start: clock.optional(),
  end: clock.optional(),
});
const reason = z.string().trim().max(200);
export const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ward"), value: wardSchema }),
  z.object({
    type: z.literal("people"),
    values: z.array(personSchema).min(1).max(500),
  }),
  z.object({ type: z.literal("policy"), value: policySchema }),
  z.object({ type: z.literal("settings"), value: settingsSchema }),
  z.object({
    type: z.literal("adjust"),
    person: key,
    pool: key,
    value: z.number().min(-10000).max(10000),
    reason: name,
  }),
  z.object({
    type: z.literal("assign"),
    items: z.array(assignment).min(1).max(4000),
  }),
  z.object({
    type: z.literal("generate"),
    strategy: z.enum(["minimal", "balanced", "wishes"]),
    preview: z.boolean(),
  }),
  z.object({
    type: z.literal("period"),
    operation: z.enum([
      "publish",
      "close",
      "reopen",
      "restore",
      "copy",
      "remind",
    ]),
    reason,
  }),
  z.object({
    type: z.literal("preference"),
    date: day,
    value: z.enum(["day", "night", "off", "extra", "clear"]),
  }),
  z.object({
    type: z.literal("leave"),
    person: key,
    kind: key,
    start: day,
    end: day,
    minutes: duration,
    unit: z.enum(["days", "hours"]),
    source: z.enum(["self", "phone", "paper"]),
    preview: z.boolean(),
  }),
  z.object({
    type: z.literal("decision"),
    id: key,
    operation: z.enum(["approve", "reject", "cancel", "reconcile"]),
    reason,
  }),
  z.object({
    type: z.literal("invite"),
    id: key,
    target: key,
    other: key.nullable(),
    deadline: z.iso.datetime(),
  }),
  z.object({
    type: z.literal("offer"),
    id: key,
    operation: z.enum([
      "accept",
      "decline",
      "confirm",
      "phoneAccept",
      "phoneDecline",
    ]),
  }),
  z.object({ type: z.literal("actual"), id: key, value: duration }),
  z.object({ type: z.literal("ack"), id: key }),
  z.object({ type: z.literal("location"), id: key, value: name }),
  z.object({ type: z.literal("benefit"), value: z.string().max(80) }),
  z.object({
    type: z.literal("parking"),
    date: day,
    night: z.boolean(),
    release: z.boolean(),
  }),
  z.object({
    type: z.literal("export"),
    format: z.enum(["csv", "xlsx", "print", "ics"]),
  }),
]);
export type Command = z.infer<typeof command>;
export const monthKey = z.string().regex(/^20\d\d-(0[1-9]|1[012])$/);
export const selection = z.object({
  month: monthKey,
  ward: key.optional(),
  team: z.boolean(),
});
export const request = selection.extend({
  revision: z.int().nonnegative(),
  action: command,
});
export type RequestData = z.infer<typeof request>;
