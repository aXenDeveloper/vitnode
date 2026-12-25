/**
 * Every browser journey, with the ID that names it in plans, reports and
 * commands. A spec takes its title, tier and area from here, so a journey
 * without an entry doesn't compile and an entry without a spec fails the run.
 */

/** `smoke` runs on every runtime change, `pr` when its area changed. */
export type Tier = "full" | "pr" | "smoke";

export const AREAS = [
  "accounts",
  "admin",
  "background",
  "blog",
  "files",
  "forum",
  "legal",
  "moderation",
  "notifications",
  "payments",
  "search",
  "ui",
] as const;

export type Area = (typeof AREAS)[number];

export type Browser = "chromium" | "firefox" | "mobile" | "webkit";

export interface JourneyEntry {
  areas: readonly Area[];
  /** Besides Chromium, only in a full run. */
  browsers?: readonly Browser[];
  /** Also runs against `vitnode dev` on a project that was never built. */
  dev?: true;
  roles: readonly string[];
  tier: Tier;
  title: string;
}

export const JOURNEYS = {
  "INST-01": {
    areas: ["accounts", "admin"],
    dev: true,
    roles: ["guest", "administrator"],
    tier: "smoke",
    title: "the first registration owns the AdminCP and a setting survives",
  },
  "AUTH-01": {
    areas: ["accounts", "admin"],
    dev: true,
    roles: ["guest", "member", "administrator"],
    tier: "smoke",
    title: "the next registration is an ordinary member",
  },
  "FOR-01": {
    areas: ["forum"],
    roles: ["administrator", "member A", "member B"],
    tier: "smoke",
    title: "a member reads a persisted reply to their topic",
  },
  "AUTH-02": {
    areas: ["accounts"],
    roles: ["member"],
    tier: "pr",
    title: "a password reset from the emailed link replaces the old password",
  },
  "AUTH-03": {
    areas: ["accounts"],
    roles: ["member"],
    tier: "full",
    title: "an authenticator is enrolled, recovered and a session revoked",
  },
  "ADM-01": {
    areas: ["admin", "accounts"],
    roles: ["administrator", "staff"],
    tier: "pr",
    title: "a scoped staff permission is granted and revoked",
  },
  "ADM-02": {
    areas: ["admin", "ui"],
    roles: ["administrator", "guest"],
    tier: "pr",
    title: "navigation and site identity change for guests and on mobile",
  },
  "ADM-03": {
    areas: ["admin", "ui"],
    roles: ["administrator", "staff", "guest"],
    tier: "full",
    title: "a page widget layout is saved, shown and restored",
  },
  "USER-01": {
    areas: ["accounts", "files"],
    browsers: ["firefox", "webkit"],
    roles: ["administrator", "member A", "member B", "guest"],
    tier: "pr",
    title: "a profile, avatar and privacy choice reach another member",
  },
  "A11Y-01": {
    areas: ["ui"],
    browsers: ["firefox", "mobile", "webkit"],
    roles: ["member"],
    tier: "pr",
    title: "a dialog and the narrow menu work by keyboard in two languages",
  },
} as const satisfies Record<string, JourneyEntry>;

export type JourneyId = keyof typeof JOURNEYS;

export const JOURNEY_IDS = Object.keys(JOURNEYS) as JourneyId[];

export const isJourneyId = (id: string): id is JourneyId =>
  Object.hasOwn(JOURNEYS, id);

export const journeyOf = (id: JourneyId): JourneyEntry => JOURNEYS[id];

/** Which browsers a journey runs in when nothing else is asked for. */
export const browsersOf = (id: JourneyId, tier: Tier): readonly Browser[] =>
  tier === "full"
    ? ["chromium", ...(journeyOf(id).browsers ?? [])]
    : ["chromium"];

/** The journeys of a tier: `pr` includes smoke, `full` includes everything. */
export const journeysOf = (tier: Tier): JourneyId[] => {
  const included: Record<Tier, readonly Tier[]> = {
    full: ["smoke", "pr", "full"],
    pr: ["smoke", "pr"],
    smoke: ["smoke"],
  };

  return JOURNEY_IDS.filter(id => included[tier].includes(journeyOf(id).tier));
};
