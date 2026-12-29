/**
 * Why staff put an account on hold. Each reason is a hold of its own: one
 * account can carry several, and releasing one leaves the others. Browser-safe.
 */
export const ACCOUNT_HOLD_REASONS = [
  "identity_review",
  "security",
  "administrative",
] as const;

export type AccountHoldReason = (typeof ACCOUNT_HOLD_REASONS)[number];

/** Reasons that never end by themselves: somebody has to release the hold. */
export const ACCOUNT_HOLD_MANUAL_REASONS: readonly AccountHoldReason[] = [
  "identity_review",
];

export const ACCOUNT_HOLD_NOTE_MAX_LENGTH = 1000;

/** Ended holds the AdminCP shows, newest first. */
export const ACCOUNT_HOLD_HISTORY_LIMIT = 20;
