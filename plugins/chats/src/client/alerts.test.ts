import { expect, it } from "vitest";

import type { AlertFacts } from "./alerts";

import { minuteOfDay, shouldAlert } from "./alerts";

const facts = (change: Partial<AlertFacts> = {}): AlertFacts => ({
  hasMention: false,
  isSettled: false,
  isViewed: false,
  kind: "direct",
  mode: "all",
  now: new Date("2026-03-10T12:00:00Z"),
  preferences: { dndUntil: null, quietHours: null },
  timeZone: "UTC",
  ...change,
});
const DO_NOT_DISTURB = { dndUntil: "2026-03-10T13:00:00Z", quietHours: null };
const QUIET = { dndUntil: null, quietHours: { from: 660, to: 780 } };

it.each<[string, boolean, Partial<AlertFacts>]>([
  ["a message", true, {}],
  ["a message in a conversation being read", false, { isViewed: true }],
  ["the member's own or a removed message", false, { isSettled: true }],
  ["a message with only mentions on", false, { mode: "mentions" }],
  [
    "a mention with only mentions on",
    true,
    { hasMention: true, mode: "mentions" },
  ],
  [
    "a mention in a muted conversation",
    false,
    { hasMention: true, mode: "none" },
  ],
  [
    "a mention in the muted global chat",
    false,
    { hasMention: true, kind: "global", mode: "none" },
  ],
  [
    "a mention under do not disturb",
    false,
    { hasMention: true, preferences: DO_NOT_DISTURB },
  ],
  ["a mention in quiet hours", false, { hasMention: true, preferences: QUIET }],
  [
    "a message after do not disturb ran out",
    true,
    { preferences: { dndUntil: "2026-03-10T11:59:59Z", quietHours: null } },
  ],
  [
    "a message outside quiet hours over midnight",
    true,
    { preferences: { dndUntil: null, quietHours: { from: 1320, to: 420 } } },
  ],
])("%s alerts: %s", (_what, isAlert, change) => {
  expect(shouldAlert(facts(change))).toBe(isAlert);
});

it("reads quiet hours in the member's time zone", () => {
  // Noon in UTC is 21:00 in Tokyo.
  const preferences = { dndUntil: null, quietHours: { from: 1200, to: 1300 } };

  expect(shouldAlert(facts({ preferences, timeZone: "Asia/Tokyo" }))).toBe(
    false,
  );
  expect(shouldAlert(facts({ preferences }))).toBe(true);
});

it("falls back to the browser's zone for one it does not know", () => {
  const now = new Date("2026-03-10T12:34:00Z");

  expect(minuteOfDay(now, "Nowhere/Land")).toBe(
    now.getHours() * 60 + now.getMinutes(),
  );
});
