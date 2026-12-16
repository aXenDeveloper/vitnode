import { describe, expect, it } from "vitest";

import {
  adminFreshUntil,
  adminSessionEnd,
  DEFAULT_ADMIN_IDLE_MS,
  DEFAULT_ADMIN_RECENT_AUTH_MS,
  DEFAULT_ADMIN_SESSION_MAX_AGE_MS,
  extendedAdminSessionExpiry,
  initialAdminSessionExpiry,
  isAdminAuthFresh,
  isAdminSessionLive,
  resolveAdminSessionPolicy,
} from "./admin-session-policy";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = Date.parse("2026-12-16T08:00:00Z");
const policy = resolveAdminSessionPolicy();

const row = (
  patch: Partial<Record<"createdAt" | "expiresAt" | "lastSeen", number>> & {
    lastAuthenticatedAt?: null | number;
  } = {},
) => {
  const createdAt = patch.createdAt ?? T0;
  const lastSeen = patch.lastSeen ?? createdAt;

  return {
    createdAt: new Date(createdAt),
    expiresAt: new Date(patch.expiresAt ?? lastSeen + policy.idleMs),
    lastAuthenticatedAt:
      patch.lastAuthenticatedAt === null
        ? null
        : new Date(patch.lastAuthenticatedAt ?? createdAt),
    lastSeen: new Date(lastSeen),
  };
};

describe("resolveAdminSessionPolicy", () => {
  it("defaults to 15 minutes idle, 8 hours absolute, 5 minutes fresh", () => {
    expect(policy).toEqual({
      idleMs: DEFAULT_ADMIN_IDLE_MS,
      maxAgeMs: DEFAULT_ADMIN_SESSION_MAX_AGE_MS,
      recentAuthMs: DEFAULT_ADMIN_RECENT_AUTH_MS,
    });
    expect([policy.idleMs, policy.maxAgeMs, policy.recentAuthMs]).toEqual([
      15 * MINUTE,
      8 * HOUR,
      5 * MINUTE,
    ]);
  });

  it("honours an explicit idle timeout", () => {
    expect(resolveAdminSessionPolicy({ adminCookieExpires: HOUR }).idleMs).toBe(
      HOUR,
    );
  });

  it("clamps idle and freshness windows to the absolute lifetime", () => {
    const short = resolveAdminSessionPolicy({
      adminCookieExpires: 2 * HOUR,
      adminRecentAuthMs: HOUR,
      adminSessionMaxAgeMs: 10 * MINUTE,
    });

    expect(short).toEqual({
      idleMs: 10 * MINUTE,
      maxAgeMs: 10 * MINUTE,
      recentAuthMs: 10 * MINUTE,
    });
  });

  it.each([
    ["a value in seconds", { adminCookieExpires: 900 }],
    ["zero", { adminSessionMaxAgeMs: 0 }],
    ["a negative value", { adminRecentAuthMs: -1 }],
    ["a fraction", { adminCookieExpires: 60_000.5 }],
    [
      "an unsafe integer",
      { adminSessionMaxAgeMs: Number.MAX_SAFE_INTEGER + 2 },
    ],
    ["more than a week", { adminSessionMaxAgeMs: 8 * 24 * HOUR }],
    ["more than an hour of freshness", { adminRecentAuthMs: 2 * HOUR }],
  ])("refuses %s", (_, input) => {
    expect(() => resolveAdminSessionPolicy(input)).toThrow(/milliseconds/);
  });
});

describe("session deadlines", () => {
  it("ends exactly at the idle deadline, not a millisecond earlier", () => {
    const session = row();
    const end = T0 + policy.idleMs;

    expect(isAdminSessionLive(session, policy, end - 1)).toBe(true);
    expect(isAdminSessionLive(session, policy, end)).toBe(false);
  });

  it("ends exactly at the absolute deadline whatever the activity", () => {
    const end = T0 + policy.maxAgeMs;
    const busy = row({ expiresAt: end + HOUR, lastSeen: end - 1 });

    expect(adminSessionEnd(busy, policy).getTime()).toBe(end);
    expect(isAdminSessionLive(busy, policy, end - 1)).toBe(true);
    expect(isAdminSessionLive(busy, policy, end)).toBe(false);
  });

  it("shortens a row written under a longer, older idle setting", () => {
    // A row extended by the old one-hour default, last seen 20 minutes ago.
    const now = T0 + HOUR;
    const legacy = row({
      expiresAt: now + 40 * MINUTE,
      lastSeen: now - 20 * MINUTE,
    });

    expect(isAdminSessionLive(legacy, policy, now)).toBe(false);
  });

  it("never extends past the cap, so continuous activity stops at 8 hours", () => {
    let session = row();
    for (let now = T0; now < T0 + 10 * HOUR; now += 5 * MINUTE) {
      if (!isAdminSessionLive(session, policy, now)) break;
      const expiresAt = extendedAdminSessionExpiry(session, policy, now);
      session = { ...session, expiresAt, lastSeen: new Date(now) };
    }

    expect(session.expiresAt.getTime()).toBe(T0 + policy.maxAgeMs);
    expect(isAdminSessionLive(session, policy, T0 + policy.maxAgeMs)).toBe(
      false,
    );
  });

  it("starts a session one idle window long", () => {
    expect(initialAdminSessionExpiry(T0, policy).getTime()).toBe(
      T0 + policy.idleMs,
    );
  });
});

describe("recent authentication", () => {
  it("is fresh until one millisecond before the window closes", () => {
    const session = row({ lastAuthenticatedAt: T0, lastSeen: T0 + 4 * MINUTE });
    const until = T0 + policy.recentAuthMs;

    expect(isAdminAuthFresh(session, policy, until - 1)).toBe(true);
    expect(isAdminAuthFresh(session, policy, until)).toBe(false);
  });

  it("is never fresh for a row that predates the column", () => {
    const session = row({ lastAuthenticatedAt: null });

    expect(adminFreshUntil(session, policy)).toBeNull();
    expect(isAdminAuthFresh(session, policy, T0)).toBe(false);
  });

  it("is never fresher than the session itself", () => {
    const session = row({
      createdAt: T0,
      lastAuthenticatedAt: T0 + policy.maxAgeMs - MINUTE,
      lastSeen: T0 + policy.maxAgeMs - MINUTE,
    });

    expect(adminFreshUntil(session, policy)?.getTime()).toBe(
      T0 + policy.maxAgeMs,
    );
  });

  it("does not count page activity", () => {
    const session = row({
      lastAuthenticatedAt: T0,
      lastSeen: T0 + 10 * MINUTE,
    });

    expect(isAdminAuthFresh(session, policy, T0 + 10 * MINUTE)).toBe(false);
  });
});
