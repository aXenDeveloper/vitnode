/**
 * The AdminCP session clock: idle timeout, absolute lifetime and the
 * recent-authentication window. Pure - every function takes `now` - so each
 * decision reads the clock once and tests drive it directly.
 */

/** Sliding idle timeout. */
export const DEFAULT_ADMIN_IDLE_MS = 15 * 60_000;
/** Hard cap from session creation, whatever the activity. */
export const DEFAULT_ADMIN_SESSION_MAX_AGE_MS = 8 * 60 * 60_000;
/** How long a full sign-in or a confirmation counts as recent. */
export const DEFAULT_ADMIN_RECENT_AUTH_MS = 5 * 60_000;
/** A passkey confirmation challenge lives this long. */
export const ADMIN_REAUTH_CHALLENGE_TTL_MS = 2 * 60_000;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Accepted ranges. The lower bounds also catch a value written in seconds
 * (`900` for 15 minutes), which would otherwise sign every admin out at once.
 */
export const ADMIN_SESSION_LIMITS = {
  adminCookieExpires: { max: 7 * 24 * HOUR, min: MINUTE },
  adminRecentAuthMs: { max: HOUR, min: 30_000 },
  adminSessionMaxAgeMs: { max: 7 * 24 * HOUR, min: 5 * MINUTE },
} as const;

export interface AdminSessionPolicy {
  /** Effective idle timeout, never longer than `maxAgeMs`. */
  idleMs: number;
  maxAgeMs: number;
  /** Effective freshness window, never longer than `maxAgeMs`. */
  recentAuthMs: number;
}

export interface AdminSessionPolicyInput {
  adminCookieExpires?: number;
  adminRecentAuthMs?: number;
  adminSessionMaxAgeMs?: number;
}

const checked = (
  name: keyof typeof ADMIN_SESSION_LIMITS,
  value: number | undefined,
  fallback: number,
): number => {
  if (value === undefined) return fallback;
  const { max, min } = ADMIN_SESSION_LIMITS[name];
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(
      `authorization.${name} must be a whole number of milliseconds between ${min} and ${max}, got ${String(value)}. Durations are in milliseconds, not seconds.`,
    );
  }

  return value;
};

/**
 * Resolves the configured windows with their defaults, clamped to the
 * absolute lifetime.
 *
 * @throws When a duration is not a safe integer inside its range.
 */
export const resolveAdminSessionPolicy = (
  input: AdminSessionPolicyInput = {},
): AdminSessionPolicy => {
  const maxAgeMs = checked(
    "adminSessionMaxAgeMs",
    input.adminSessionMaxAgeMs,
    DEFAULT_ADMIN_SESSION_MAX_AGE_MS,
  );

  return {
    idleMs: Math.min(
      checked(
        "adminCookieExpires",
        input.adminCookieExpires,
        DEFAULT_ADMIN_IDLE_MS,
      ),
      maxAgeMs,
    ),
    maxAgeMs,
    recentAuthMs: Math.min(
      checked(
        "adminRecentAuthMs",
        input.adminRecentAuthMs,
        DEFAULT_ADMIN_RECENT_AUTH_MS,
      ),
      maxAgeMs,
    ),
  };
};

/** The timestamps of one admin session row that the policy reads. */
export interface AdminSessionTimes {
  createdAt: Date;
  expiresAt: Date;
  lastAuthenticatedAt: Date | null;
  lastSeen: Date;
}

/** `createdAt + maxAge`: no activity moves it. */
export const adminSessionAbsoluteEnd = (
  { createdAt }: Pick<AdminSessionTimes, "createdAt">,
  policy: AdminSessionPolicy,
): Date => new Date(createdAt.getTime() + policy.maxAgeMs);

/**
 * When the session ends: the earliest of the stored expiry, the idle deadline
 * and the absolute deadline. Applying all three also shortens rows written
 * under a longer, older setting.
 */
export const adminSessionEnd = (
  session: Omit<AdminSessionTimes, "lastAuthenticatedAt">,
  policy: AdminSessionPolicy,
): Date =>
  new Date(
    Math.min(
      session.expiresAt.getTime(),
      session.lastSeen.getTime() + policy.idleMs,
      adminSessionAbsoluteEnd(session, policy).getTime(),
    ),
  );

/** Whether the session is still usable at `now`. Ends exactly at its end. */
export const isAdminSessionLive = (
  session: Omit<AdminSessionTimes, "lastAuthenticatedAt">,
  policy: AdminSessionPolicy,
  now: number,
): boolean => now < adminSessionEnd(session, policy).getTime();

/** The expiry of a brand-new session. */
export const initialAdminSessionExpiry = (
  now: number,
  policy: AdminSessionPolicy,
): Date => new Date(now + Math.min(policy.idleMs, policy.maxAgeMs));

/** The expiry after activity at `now`: one idle window on, never past the cap. */
export const extendedAdminSessionExpiry = (
  session: Pick<AdminSessionTimes, "createdAt">,
  policy: AdminSessionPolicy,
  now: number,
): Date =>
  new Date(
    Math.min(
      now + policy.idleMs,
      adminSessionAbsoluteEnd(session, policy).getTime(),
    ),
  );

/**
 * Until when the last credential check counts as recent, or `null` when the
 * session has never proven one (a row from before this column existed).
 * Never later than the session's own end.
 */
export const adminFreshUntil = (
  session: AdminSessionTimes,
  policy: AdminSessionPolicy,
): Date | null =>
  session.lastAuthenticatedAt
    ? new Date(
        Math.min(
          session.lastAuthenticatedAt.getTime() + policy.recentAuthMs,
          adminSessionEnd(session, policy).getTime(),
        ),
      )
    : null;

/** Whether a credential was proven recently enough at `now`. */
export const isAdminAuthFresh = (
  session: AdminSessionTimes,
  policy: AdminSessionPolicy,
  now: number,
): boolean => {
  const until = adminFreshUntil(session, policy);

  return (
    until !== null &&
    now < until.getTime() &&
    isAdminSessionLive(session, policy, now)
  );
};
