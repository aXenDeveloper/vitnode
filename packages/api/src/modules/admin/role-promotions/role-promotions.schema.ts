import { z } from "@hono/zod-openapi";

import { zodPromotionRuleInput } from "@/lib/role-promotions/engine";

export const zodRuleIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

export const zodRuleRole = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

/** A stored rule with what the list shows next to it. */
export const zodPromotionRule = zodPromotionRuleInput.extend({
  appliedCount: z.number(),
  createdAt: z.date(),
  id: z.number(),
  lastRunAt: z.date().nullable(),
  position: z.number(),
  role: zodRuleRole,
  updatedAt: z.date(),
});

export { zodPromotionRuleInput };
