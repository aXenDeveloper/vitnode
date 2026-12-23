import { z } from "zod";

import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import {
  PROMOTION_RULE_ACTIONS,
  ROLE_GRANT_END_REASONS,
  ROLE_GRANT_SLOTS,
  ROLE_GRANT_SOURCES,
} from "@/lib/shared/role-automation";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";
import { eventDate } from "./wire";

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
 * A member received a temporary role (staff or a promotion rule with a
 * duration). `expiresAt` is ISO 8601, or `null` for no end.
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

/** A running temporary role got a new end date (staff or a promotion rule extended it). */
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

/**
 * Staff sanctioned a role. One event for the role, never one per member: it
 * applies to whoever holds the role, now or later.
 */
export const roleSanctionAppliedEvent = defineEvent({
  pluginId,
  name: "role.sanction.applied",
  payload: z.object({
    /** ISO string on the wire, a `Date` for listeners; `null` for an indefinite sanction. */
    endsAt: eventDate().nullable(),
    roleId: z.number().int(),
    sanctionId: z.number().int(),
    type: z.enum(SANCTION_TYPES),
  }),
});

/** Staff lifted one sanction of a role. Others may still apply to its members. */
export const roleSanctionRevokedEvent = defineEvent({
  pluginId,
  name: "role.sanction.revoked",
  payload: z.object({
    revokedById: z.number().int(),
    roleId: z.number().int(),
    sanctionId: z.number().int(),
    type: z.enum(SANCTION_TYPES),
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
  roleSanctionAppliedEvent,
  roleSanctionRevokedEvent,
];
