import { z } from "@hono/zod-openapi";

import { zodPromotionRuleInput } from "@/lib/role-promotions/engine";
import { zodGrantUser } from "@/modules/admin/role-grants/role-grants.schema";
import { zodRoleRef } from "@/modules/roles/lib/role-refs";

export const zodRuleIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

export const zodRuleRole = zodRoleRef.extend({
  prefix: z.string().nullable(),
});

/** One member a rule applied to, with the end of a temporary role it gave. */
export const zodPromotionHistoryItem = z.object({
  appliedAt: z.date(),
  endedAt: z.date().nullable(),
  expiresAt: z.date().nullable(),
  grantId: z.number().nullable(),
  user: zodGrantUser,
});

/** A stored rule with what the list shows next to it. */
export const zodPromotionRule = zodPromotionRuleInput.extend({
  appliedCount: z.number(),
  createdAt: z.date(),
  id: z.number(),
  lastRunAt: z.date().nullable(),
  position: z.number(),
  /** The last few members it applied to, newest first. */
  recentMembers: z.array(zodGrantUser),
  updatedAt: z.date(),
});

export { zodPromotionRuleInput };
