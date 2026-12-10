import { z } from "zod";

import {
  PROMOTION_RULE_ACTIONS,
  ROLE_GRANT_END_REASONS,
  ROLE_GRANT_SLOTS,
  ROLE_GRANT_SOURCES,
} from "@/lib/shared/role-automation";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

export const roleCreatedEvent = defineEvent({
  pluginId,
  name: "role.created",
  payload: z.object({ roleId: z.number().int() }),
});

export const roleUpdatedEvent = defineEvent({
  pluginId,
  name: "role.updated",
  payload: z.object({ roleId: z.number().int() }),
});

export const roleDeletedEvent = defineEvent({
  pluginId,
  name: "role.deleted",
  payload: z.object({ roleId: z.number().int() }),
});

const grantPayload = z.object({
  grantId: z.number().int(),
  roleId: z.number().int(),
  userId: z.number().int(),
});

/**
 * A member received a temporary role (staff, a promotion rule with a duration
 * or a purchase). `expiresAt` is ISO 8601, or `null` for no end.
 */
export const roleGrantCreatedEvent = defineEvent({
  pluginId,
  name: "role.grant.created",
  payload: grantPayload.extend({
    expiresAt: z.string().nullable(),
    slot: z.enum(ROLE_GRANT_SLOTS),
    source: z.enum(ROLE_GRANT_SOURCES),
  }),
});

/** A running temporary role got a new end date (bought again, or staff extended it). */
export const roleGrantExtendedEvent = defineEvent({
  pluginId,
  name: "role.grant.extended",
  payload: grantPayload.extend({ expiresAt: z.string().nullable() }),
});

/**
 * A temporary role stopped. `restoredRoleId` is the primary role put back, or
 * `null` when no role changed (a secondary role, `superseded`, `permanent`).
 */
export const roleGrantEndedEvent = defineEvent({
  pluginId,
  name: "role.grant.ended",
  payload: grantPayload.extend({
    reason: z.enum(ROLE_GRANT_END_REASONS),
    restoredRoleId: z.number().int().nullable(),
  }),
});

export const rolePromotionRuleCreatedEvent = defineEvent({
  pluginId,
  name: "role.promotion_rule.created",
  payload: z.object({ ruleId: z.number().int() }),
});

export const rolePromotionRuleUpdatedEvent = defineEvent({
  pluginId,
  name: "role.promotion_rule.updated",
  payload: z.object({ ruleId: z.number().int() }),
});

export const rolePromotionRuleDeletedEvent = defineEvent({
  pluginId,
  name: "role.promotion_rule.deleted",
  payload: z.object({ ruleId: z.number().int() }),
});

/** A promotion rule changed a member's roles (`reverted`: a `sync` rule undid it). */
export const rolePromotionAppliedEvent = defineEvent({
  pluginId,
  name: "role.promotion.applied",
  payload: z.object({
    action: z.enum(PROMOTION_RULE_ACTIONS),
    reverted: z.boolean(),
    roleId: z.number().int(),
    ruleId: z.number().int(),
    userId: z.number().int(),
  }),
});

export const rolePackageCreatedEvent = defineEvent({
  pluginId,
  name: "role.package.created",
  payload: z.object({ packageId: z.number().int() }),
});

export const rolePackageUpdatedEvent = defineEvent({
  pluginId,
  name: "role.package.updated",
  payload: z.object({ packageId: z.number().int() }),
});

export const rolePackageDeletedEvent = defineEvent({
  pluginId,
  name: "role.package.deleted",
  payload: z.object({ packageId: z.number().int() }),
});

/** A role store purchase was paid and its role granted or extended. */
export const rolePackagePurchasedEvent = defineEvent({
  pluginId,
  name: "role.package.purchased",
  payload: z.object({
    grantId: z.number().int(),
    packageId: z.number().int().nullable(),
    purchaseId: z.string(),
    userId: z.number().int(),
  }),
});

/** Every `role.*` event core defines. */
export const roleEventDefinitions = [
  roleCreatedEvent,
  roleUpdatedEvent,
  roleDeletedEvent,
  roleGrantCreatedEvent,
  roleGrantExtendedEvent,
  roleGrantEndedEvent,
  rolePromotionRuleCreatedEvent,
  rolePromotionRuleUpdatedEvent,
  rolePromotionRuleDeletedEvent,
  rolePromotionAppliedEvent,
  rolePackageCreatedEvent,
  rolePackageUpdatedEvent,
  rolePackageDeletedEvent,
  rolePackagePurchasedEvent,
];
