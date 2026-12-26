import type { Month, Person, Policy, State, Ward } from "./model";
export const emptyMonth = (): Month => ({
  draft: [],
  live: [],
  versions: {},
  closedWards: [],
  preferences: [],
  offers: [],
  parking: [],
  benefits: [],
  sealed: false,
});
export const person = (ward: string, start: string): Person => ({
  id: crypto.randomUUID(),
  number: "",
  name: "",
  wards: [ward],
  lead: [],
  user: null,
  start,
  end: null,
  position: "RN",
  minutes: 455,
  fte: 100,
  rest: 660,
  weekly: 35,
  cap: 180,
  contract: "UoP",
  allowed: [],
  skills: [],
  profile: [],
});
export const newWard = (office = false): Ward => ({
  id: crypto.randomUUID(),
  name: "",
  deputy: null,
  from: null,
  until: null,
  requestDay: 15,
  holidays: [],
  shifts: (office
    ? [["B", "07:00", "15:00"]]
    : [
        ["D", "07:00", "19:00"],
        ["N", "19:00", "07:00"],
      ]
  ).map(([code, start, end]) => ({
    code,
    start,
    end,
    minimum: 1,
    qualified: 0,
    skill: "",
    remote: office,
    weekdays: office ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6],
  })),
});
export const policy = (
  id: string,
  name: string,
  unit: Policy["unit"],
  limit: number,
): Policy => ({
  id,
  name,
  unit,
  limit,
  pool: id,
  roles: [],
  approvers: [],
  wards: [],
  basis: "calendar",
  rules: [{ min: 1, notice: 0, unit: "days", by: 0, mode: "manager" }],
});
export const initial = (): State => {
  const annual = policy("annual", "Urlop wypoczynkowy", "hours", 0);
  annual.rules = [
    { min: 1, notice: 2, unit: "days", by: 1, mode: "manager" },
    { min: 3, notice: 7, unit: "days", by: 3, mode: "manager" },
    { min: 8, notice: 1, unit: "months", by: 7, mode: "manager" },
  ];
  const force = policy("force", "Siła wyższa", "choice", 2),
    urgent = policy("urgent", "Nagła nieobecność", "none", 0);
  force.rules[0].mode = "record";
  urgent.rules[0].mode = "record";
  return {
    revision: 0,
    wards: [],
    people: [],
    leaves: [],
    adjustments: [],
    months: {},
    policies: [
      annual,
      { ...policy("demand", "Na żądanie", "days", 4), pool: "annual" },
      force,
      urgent,
      policy("care", "Opiekuńczy", "days", 5),
      policy("special", "Okolicznościowy", "none", 0),
      policy("free", "Bezpłatny", "none", 0),
      policy("training", "Szkolenie", "none", 0),
    ],
    settings: {
      zone: "Europe/Warsaw",
      spots: 0,
      locations: ["Oddział", "Biuro", "Zdalnie", "Teren"],
      benefit: "MultiSport",
      options: [],
      cutoff: 10,
      hour: 0,
      benefitRoles: [],
      renew: false,
      limit: 0,
    },
  };
};
