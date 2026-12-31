import type { RichTextDocument } from "@/content/rich-text/document";
import type { MultiLangValue } from "@/lib/helpers/multi-lang";

/** Moderator permissions of core's `warnings` module. */
export const WARNING_PERMISSIONS = {
  inspectIps: "can_inspect_ips",
  revealIps: "can_reveal_ips",
  reviewAccounts: "can_review_accounts",
  view: "can_view",
  warn: "can_warn",
  overridePoints: "can_override_points",
  overrideExpiration: "can_override_expiration",
  viewNotes: "can_view_notes",
  revoke: "can_revoke",
  viewSanctions: "can_view_sanctions",
  manageSanctions: "can_manage_sanctions",
} as const;

/** The core permission module holding {@link WARNING_PERMISSIONS}. */
export const WARNING_PERMISSION_MODULE = "warnings";

export const WARNING_LIMITS = {
  maxPoints: 100,
  maxThresholdPoints: 1000,
  maxReasons: 50,
  maxThresholds: 20,
  /** Five years, the longest expiration or suspension a form accepts. */
  maxDurationHours: 24 * 365 * 5,
  /** Five years, the longest automatic suspension a warning action sets. */
  maxDurationMinutes: 60 * 24 * 365 * 5,
  messageMinLength: 3,
  messageMaxLength: 2000,
  /** The largest rich-text document a message or staff note may serialize to. */
  documentMaxBytes: 64 * 1024,
  noteMaxLength: 2000,
  /** Why a sanction was applied. For staff only. */
  sanctionReasonMaxLength: 1000,
  systemRequestKeyMaxLength: 255,
  explanationMinLength: 3,
  reasonTitleMaxLength: 100,
  reasonDescriptionMaxLength: 255,
  reasonMessageMaxLength: 2000,
  pageSize: 25,
} as const;

export const WARNING_STATUSES = ["active", "expired", "revoked"] as const;

export type WarningStatus = (typeof WARNING_STATUSES)[number];

export const WARNING_THRESHOLD_ACTIONS = [
  "suspend_temporary",
  "suspend_indefinite",
] as const;

export type WarningThresholdAction = (typeof WARNING_THRESHOLD_ACTIONS)[number];

/**
 * Kinds of sanction, strongest first. All of them work on one account and on
 * every member of a role.
 *
 * - `suspension` - the account is treated as a guest and has no AdminCP.
 * - `posting_restriction` - no new content, replies or edits of own content.
 * - `content_approval` - new content and edits of own content wait for another
 *   person who may approve them.
 */
export const SANCTION_TYPES = [
  "suspension",
  "posting_restriction",
  "content_approval",
] as const;

export type SanctionType = (typeof SANCTION_TYPES)[number];

export const SANCTION_SOURCES = ["threshold", "manual"] as const;

export type SanctionSource = (typeof SANCTION_SOURCES)[number];

/** The message a warned member reads: one rich-text document per language. */
export type WarningMessage = MultiLangValue<RichTextDocument>;

/** What a warning remembers about its reason, so renaming the reason never rewrites history. */
export interface WarningReasonSnapshot {
  title: MultiLangValue;
}

/** What a warning remembers about the content it was issued for. */
export interface WarningContentSnapshot {
  title: null | string;
  url: null | string;
}

/** What a threshold sanction remembers about the rule that created it. */
export interface SanctionThresholdSnapshot {
  action: WarningThresholdAction;
  durationMinutes: null | number;
  points: number;
}

/**
 * The status of a warning at `now`, derived from timestamps on every read so
 * it never depends on a scheduled job having run.
 */
export const warningStatusAt = (
  warning: { expiresAt: Date | null; revokedAt: Date | null },
  now: Date,
): WarningStatus => {
  if (warning.revokedAt) return "revoked";
  if (warning.expiresAt && warning.expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }

  return "active";
};

/** The points a user holds at `now`: warnings neither revoked nor expired. */
export const activeWarningPoints = (
  warnings: readonly {
    expiresAt: Date | null;
    points: number;
    revokedAt: Date | null;
  }[],
  now: Date,
): number =>
  warnings.reduce(
    (total, warning) =>
      warningStatusAt(warning, now) === "active"
        ? total + warning.points
        : total,
    0,
  );

export interface WarningThresholdRule {
  action: WarningThresholdAction;
  durationMinutes: null | number;
  enabled: boolean;
  id: number;
  points: number;
}

export interface ThresholdEvaluation<T extends WarningThresholdRule> {
  /** The one rule to apply: the highest crossed one, or `null`. */
  applied: null | T;
  /** Every enabled rule the change crossed, lowest first. */
  crossed: T[];
}

/**
 * Which threshold rules a change of active points from `before` to `after`
 * crosses - a rule at `points` is crossed when `before < points <= after` -
 * and which one applies: only the highest, so one warning never creates two
 * suspensions. A rule already at or below `before` was crossed earlier and is
 * not applied again.
 */
export const evaluateWarningThresholds = <T extends WarningThresholdRule>({
  after,
  before,
  rules,
}: {
  after: number;
  before: number;
  rules: readonly T[];
}): ThresholdEvaluation<T> => {
  const crossed = rules
    .filter(
      rule => rule.enabled && before < rule.points && rule.points <= after,
    )
    .sort((a, b) => a.points - b.points || a.id - b.id);

  return { applied: crossed.at(-1) ?? null, crossed };
};

/** When a suspension created by `rule` at `now` ends; `null` for indefinite. */
export const thresholdSuspensionEnd = (
  rule: Pick<WarningThresholdRule, "action" | "durationMinutes">,
  now: Date,
): Date | null =>
  rule.action === "suspend_temporary" && rule.durationMinutes
    ? new Date(now.getTime() + rule.durationMinutes * 60 * 1000)
    : null;

export const isSanctionActiveAt = (
  sanction: { endsAt: Date | null; revokedAt: Date | null; startsAt: Date },
  now: Date,
): boolean =>
  !sanction.revokedAt &&
  sanction.startsAt.getTime() <= now.getTime() &&
  (sanction.endsAt === null || sanction.endsAt.getTime() > now.getTime());
