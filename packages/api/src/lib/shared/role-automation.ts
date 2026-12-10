/**
 * Constants shared by the role grants, promotion rules and role store, read by
 * the API and the AdminCP alike. Browser-safe.
 */

/** Which of a member's roles a grant occupies. */
export const ROLE_GRANT_SLOTS = ["primary", "secondary"] as const;
export type RoleGrantSlot = (typeof ROLE_GRANT_SLOTS)[number];

/** Who created a grant: staff by hand, a promotion rule, or a purchase. */
export const ROLE_GRANT_SOURCES = ["admin", "promotion", "purchase"] as const;
export type RoleGrantSource = (typeof ROLE_GRANT_SOURCES)[number];

/**
 * Why a grant stopped:
 * - `expired`: its time ran out and the previous role came back.
 * - `revoked`: staff ended it early.
 * - `superseded`: the primary role had already been changed by someone else,
 *   so nothing was restored.
 * - `replaced`: another temporary primary role took its place.
 * - `permanent`: staff kept the role for good.
 */
export const ROLE_GRANT_END_REASONS = [
  "expired",
  "revoked",
  "superseded",
  "replaced",
  "permanent",
] as const;
export type RoleGrantEndReason = (typeof ROLE_GRANT_END_REASONS)[number];

/** Filters of the AdminCP temporary roles list. */
export const ROLE_GRANT_STATUSES = ["active", "expiring", "ended"] as const;
export type RoleGrantStatus = (typeof ROLE_GRANT_STATUSES)[number];

/** "Expiring soon" in the AdminCP and the reminder notification, in days. */
export const ROLE_GRANT_EXPIRING_DAYS = 7;
/** How many days before the end a member is reminded. */
export const ROLE_GRANT_REMIND_DAYS = 3;

/** The longest a single grant or extension may last. */
export const ROLE_GRANT_MAX_DAYS = 3650;

/**
 * - `once`: a member is promoted once and keeps the role, even when they later
 *   stop matching. Staff can override it.
 * - `sync`: the role follows the conditions; it is taken back when they stop
 *   matching.
 */
export const PROMOTION_RULE_MODES = ["once", "sync"] as const;
export type PromotionRuleMode = (typeof PROMOTION_RULE_MODES)[number];

export const PROMOTION_RULE_ACTIONS = [
  "set_primary",
  "add_secondary",
  "remove_secondary",
] as const;
export type PromotionRuleAction = (typeof PROMOTION_RULE_ACTIONS)[number];

export const PROMOTION_MATCH = ["all", "any"] as const;
export type PromotionMatch = (typeof PROMOTION_MATCH)[number];

export const PROMOTION_OPERATORS = [
  "gte",
  "lte",
  "eq",
  "is",
  "is_not",
  "within",
  "not_within",
] as const;
export type PromotionOperator = (typeof PROMOTION_OPERATORS)[number];

/** What a condition's value input looks like in the rule editor. */
export const PROMOTION_INPUT_KINDS = [
  "number",
  "days",
  "boolean",
  "roles",
  "content_count",
] as const;
export type PromotionInputKind = (typeof PROMOTION_INPUT_KINDS)[number];

/** One condition of a promotion rule, as the rule editor stores it. */
export interface PromotionCondition {
  /** `content_count` only: the content type to count, `{pluginId}:{contentTypeId}`. */
  contentType?: string;
  op: PromotionOperator;
  /** A condition type id, e.g. `reputation`. */
  type: string;
  /** A number, a number of days, `true`/`false`, or role ids. */
  value: boolean | number | number[];
}

/** A nested group: conditions joined by `match`. One level deep only. */
export interface PromotionConditionGroup {
  items: PromotionCondition[];
  match: PromotionMatch;
}

/** A rule's whole condition tree. */
export interface PromotionConditions {
  items: (PromotionCondition | PromotionConditionGroup)[];
  match: PromotionMatch;
}

export const isPromotionConditionGroup = (
  item: PromotionCondition | PromotionConditionGroup,
): item is PromotionConditionGroup => "items" in item;

/** Conditions in one rule, groups included, to keep rule SQL bounded. */
export const PROMOTION_MAX_CONDITIONS = 20;

/** Purchases of the role store. Mirrors the payment, kept for history. */
export const ROLE_PURCHASE_STATUSES = [
  "pending",
  "paid",
  "failed",
  "expired",
] as const;
export type RolePurchaseStatus = (typeof ROLE_PURCHASE_STATUSES)[number];

/** The payment reference prefix of role store purchases. */
export const ROLE_PURCHASE_REFERENCE_PREFIX = "role-package:";
