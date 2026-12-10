import { sql } from "drizzle-orm";
import {
  camelCase,
  check,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type {
  PromotionConditions,
  PromotionRuleAction,
  PromotionRuleMode,
  RoleGrantSlot,
  RolePurchaseStatus,
} from "@/lib/shared/role-automation";

import {
  PROMOTION_RULE_ACTIONS,
  PROMOTION_RULE_MODES,
  ROLE_GRANT_SLOTS,
  ROLE_PURCHASE_STATUSES,
} from "@/lib/shared/role-automation";

import { core_roles } from "./roles";
import { core_users, core_users_role_grants } from "./users";

/**
 * A promotion rule staff build in the AdminCP: members matching `conditions`
 * get `action` applied to `roleId` by the hourly `role-promotions` cron job.
 * Rules run in `position` order.
 */
export const core_role_promotion_rules = camelCase.table.withRLS(
  "core_role_promotion_rules",
  t => ({
    id: t.serial().primaryKey(),
    name: t.varchar({ length: 255 }).notNull(),
    enabled: t.boolean().notNull().default(true),
    position: t.integer().notNull().default(0),
    mode: t
      .varchar({ enum: PROMOTION_RULE_MODES, length: 16 })
      .$type<PromotionRuleMode>()
      .notNull()
      .default("once"),
    conditions: t.jsonb().$type<PromotionConditions>().notNull(),
    /** Only members holding one of these roles; empty for everyone. */
    fromRoleIds: t
      .integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    /** Never members holding one of these roles. */
    excludeRoleIds: t
      .integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    action: t
      .varchar({ enum: PROMOTION_RULE_ACTIONS, length: 32 })
      .$type<PromotionRuleAction>()
      .notNull(),
    roleId: t
      .integer()
      .references(() => core_roles.id, { onDelete: "cascade" })
      .notNull(),
    /** Set: the role is a temporary grant for this many days. */
    durationDays: t.integer(),
    /** A member this rule applied to is skipped by the rules after it in the same run. */
    stopProcessing: t.boolean().notNull().default(false),
    lastRunAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    index("core_role_promotion_rules_position_idx").on(t.position, t.id),
    index("core_role_promotion_rules_role_idx").on(t.roleId),
  ],
);

/**
 * A member a promotion rule applied to. Keeps `once` rules from applying twice
 * and lets `sync` rules undo exactly what they did.
 */
export const core_role_promotion_applications = camelCase.table.withRLS(
  "core_role_promotion_applications",
  t => ({
    ruleId: t
      .integer()
      .references(() => core_role_promotion_rules.id, { onDelete: "cascade" })
      .notNull(),
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    /** Primary-role rules: the role before, restored when a `sync` rule undoes it. */
    previousRoleId: t.integer().references(() => core_roles.id, {
      onDelete: "set null",
    }),
    /** Rules with a duration: the temporary grant they created. */
    grantId: t.integer().references(() => core_users_role_grants.id, {
      onDelete: "set null",
    }),
    appliedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.ruleId, t.userId] }),
    index("core_role_promotion_applications_user_idx").on(t.userId),
    index("core_role_promotion_applications_applied_at_idx").on(
      t.ruleId,
      t.appliedAt,
    ),
  ],
);

/**
 * Something members can buy in the role store: a role for `durationDays`.
 * Only offered while at least one payment provider is configured.
 */
export const core_role_packages = camelCase.table.withRLS(
  "core_role_packages",
  t => ({
    id: t.serial().primaryKey(),
    roleId: t
      .integer()
      .references(() => core_roles.id, { onDelete: "cascade" })
      .notNull(),
    slot: t
      .varchar({ enum: ROLE_GRANT_SLOTS, length: 16 })
      .$type<RoleGrantSlot>()
      .notNull()
      .default("primary"),
    durationDays: t.integer().notNull(),
    /** Minor units (cents). */
    amount: t.bigint({ mode: "number" }).notNull(),
    currency: t.varchar({ length: 3 }).notNull(),
    /** A configured provider instance id; `null` uses the first one. */
    providerId: t.varchar({ length: 100 }),
    description: t.varchar({ length: 500 }),
    /** A member holding the role may buy again to add time. */
    allowExtend: t.boolean().notNull().default(true),
    /** Only members holding one of these roles may buy; empty for everyone. */
    buyerRoleIds: t
      .integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    enabled: t.boolean().notNull().default(true),
    position: t.integer().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    check("core_role_packages_amount_positive", sql`"amount" > 0`),
    check("core_role_packages_duration_positive", sql`"durationDays" > 0`),
    index("core_role_packages_position_idx").on(t.position, t.id),
    index("core_role_packages_role_idx").on(t.roleId),
  ],
);

/**
 * One checkout of a role package. The package is copied in, so editing or
 * deleting it later never changes what a member paid for.
 */
export const core_role_package_purchases = camelCase.table.withRLS(
  "core_role_package_purchases",
  t => ({
    id: t.uuid().primaryKey(),
    packageId: t.integer().references(() => core_role_packages.id, {
      onDelete: "set null",
    }),
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    roleId: t
      .integer()
      .references(() => core_roles.id, { onDelete: "set null" }),
    slot: t
      .varchar({ enum: ROLE_GRANT_SLOTS, length: 16 })
      .$type<RoleGrantSlot>()
      .notNull(),
    durationDays: t.integer().notNull(),
    amount: t.bigint({ mode: "number" }).notNull(),
    currency: t.varchar({ length: 3 }).notNull(),
    providerId: t.varchar({ length: 100 }).notNull(),
    status: t
      .varchar({ enum: ROLE_PURCHASE_STATUSES, length: 16 })
      .$type<RolePurchaseStatus>()
      .notNull()
      .default("pending"),
    paymentId: t.uuid(),
    grantId: t.integer().references(() => core_users_role_grants.id, {
      onDelete: "set null",
    }),
    fulfilledAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    index("core_role_package_purchases_user_idx").on(t.userId, t.createdAt),
    index("core_role_package_purchases_created_at_id_idx").on(
      t.createdAt,
      t.id,
    ),
    index("core_role_package_purchases_package_idx").on(t.packageId),
    uniqueIndex("core_role_package_purchases_payment_unique")
      .on(t.paymentId)
      .where(sql`"paymentId" IS NOT NULL`),
  ],
);
